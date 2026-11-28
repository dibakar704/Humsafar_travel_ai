import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  CurrencyCode,
  GroundSource,
  StayType,
  TransportMode,
  TripParams,
} from '../types/trip.ts';

const WIKI_UA = 'HumsafarAI/1.0 (https://aistudio.google.com)';

const imageCache = new Map<string, { url: string; ts: number }>();
const IMAGE_TTL_MS = 6 * 60 * 60 * 1000;

const photoBufferCache = new Map<
  string,
  { buf: Buffer; contentType: string; ts: number }
>();
const photoInflight = new Map<
  string,
  Promise<{ buf: Buffer; contentType: string } | null>
>();
const PHOTO_BUF_TTL_MS = 12 * 60 * 60 * 1000;

export function toProxiedImageUrl(
  wikimediaUrl: string,
  fallbackAsset?: string
): string {
  const params = new URLSearchParams({ url: wikimediaUrl });
  if (fallbackAsset && fallbackAsset.startsWith('/assets/')) {
    params.set('fb', fallbackAsset);
  }
  return `/api/photo?${params.toString()}`;
}

export async function fetchProxiedImageBuffer(
  targetUrl: string
): Promise<{ buf: Buffer; contentType: string } | null> {
  try {
    const parsed = new URL(targetUrl);
    if (
      parsed.protocol !== 'https:' ||
      !(
        parsed.hostname === 'thumb.wikimedia.org' ||
        parsed.hostname === 'upload.wikimedia.org' ||
        parsed.hostname === 'commons.wikimedia.org'
      )
    ) {
      return null;
    }
  } catch {
    return null;
  }

  const cached = photoBufferCache.get(targetUrl);
  if (cached && Date.now() - cached.ts < PHOTO_BUF_TTL_MS) {
    return { buf: cached.buf, contentType: cached.contentType };
  }

  const existing = photoInflight.get(targetUrl);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': WIKI_UA,
          Accept: 'image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 500 || arr.byteLength > 8 * 1024 * 1024) {
        return null;
      }
      const entry = {
        buf: Buffer.from(arr),
        contentType,
        ts: Date.now(),
      };
      if (photoBufferCache.size >= 140) {
        const oldest = photoBufferCache.keys().next().value;
        if (oldest) photoBufferCache.delete(oldest);
      }
      photoBufferCache.set(targetUrl, entry);
      return { buf: entry.buf, contentType: entry.contentType };
    } catch {
      return null;
    } finally {
      photoInflight.delete(targetUrl);
    }
  })();

  photoInflight.set(targetUrl, task);
  return task;
}

let fxCache: { rates: Record<CurrencyCode, number>; ts: number } | null = null;
const FX_TTL_MS = 30 * 60 * 1000;

export interface LiveMarketQuote {
  transport: Record<
    Exclude<TransportMode, 'No preference'>,
    { perPersonRoundTripInr: number; hoursOneWay: number; note?: string }
  >;
  stays: Record<StayType, number>;
  dailyMealsPerPersonInr: number;
  dailyLocalTransitPerPersonInr: number;
  attractionEntryPerPersonInr: number;
  marketNote: string;
  sources: GroundSource[];
}

const marketQuoteCache = new Map<
  string,
  { quote: LiveMarketQuote; ts: number }
>();
const MARKET_TTL_MS = 20 * 60 * 1000;

export async function fetchLiveFxRates(): Promise<Record<CurrencyCode, number>> {
  if (fxCache && Date.now() - fxCache.ts < FX_TTL_MS) {
    return fxCache.rates;
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/INR', {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        rates?: { USD?: number; EUR?: number };
      };
      if (
        typeof data.rates?.USD === 'number' &&
        typeof data.rates?.EUR === 'number' &&
        data.rates.USD > 0 &&
        data.rates.EUR > 0
      ) {
        const rates: Record<CurrencyCode, number> = {
          INR: 1,
          USD: Number(data.rates.USD.toFixed(6)),
          EUR: Number(data.rates.EUR.toFixed(6)),
        };
        fxCache = { rates, ts: Date.now() };
        return rates;
      }
    }
  } catch {
    // Fall back to cached or baseline exchange rates
  }

  return (
    fxCache?.rates || {
      INR: 1,
      USD: 0.0115,
      EUR: 0.0105,
    }
  );
}

export async function fetchWikipediaImages(
  rawTitles: string[]
): Promise<Record<string, string>> {
  const cleanTitles = [
    ...new Set(rawTitles.map((t) => t.trim()).filter((t) => t.length >= 2)),
  ].slice(0, 80);

  const result: Record<string, string> = {};
  const missing: string[] = [];
  const now = Date.now();

  for (const title of cleanTitles) {
    const cached = imageCache.get(title.toLowerCase());
    if (cached && now - cached.ts < IMAGE_TTL_MS) {
      if (cached.url) result[title] = cached.url;
    } else {
      missing.push(title);
    }
  }

  if (!missing.length) return result;

  // Query Wikipedia in batches of 20 titles
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    try {
      const url = new URL('https://en.wikipedia.org/w/api.php');
      url.search = new URLSearchParams({
        action: 'query',
        titles: batch.join('|'),
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: '900',
        redirects: '1',
        format: 'json',
      }).toString();

      const res = await fetch(url, {
        headers: { 'User-Agent': WIKI_UA },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;

      const data = (await res.json()) as {
        query?: {
          normalized?: Array<{ from: string; to: string }>;
          redirects?: Array<{ from: string; to: string }>;
          pages?: Record<
            string,
            { title?: string; thumbnail?: { source?: string } }
          >;
        };
      };

      const redirectMap = new Map<string, string>();
      for (const n of data.query?.normalized || []) {
        redirectMap.set(n.from, n.to);
      }
      for (const r of data.query?.redirects || []) {
        redirectMap.set(r.from, r.to);
      }

      const titleToThumb = new Map<string, string>();
      for (const page of Object.values(data.query?.pages || {})) {
        if (page.title && page.thumbnail?.source) {
          titleToThumb.set(page.title.toLowerCase(), page.thumbnail.source);
        }
      }

      for (const original of batch) {
        let resolved = original;
        for (let hop = 0; hop < 4; hop++) {
          const next = redirectMap.get(resolved);
          if (!next || next === resolved) break;
          resolved = next;
        }
        const thumb =
          titleToThumb.get(resolved.toLowerCase()) ||
          titleToThumb.get(original.toLowerCase());
        if (thumb && thumb.startsWith('https://')) {
          const proxied = toProxiedImageUrl(thumb);
          result[original] = proxied;
          setImageCache(original, proxied);
        }
      }
    } catch {
      // Non-fatal: continue with remaining batches
    }
  }

  // Fallback search for up to 10 titles that did not resolve directly
  const unresolved = missing.filter((t) => !result[t]).slice(0, 10);
  await Promise.all(
    unresolved.map(async (title) => {
      try {
        const searchUrl = new URL('https://en.wikipedia.org/w/api.php');
        searchUrl.search = new URLSearchParams({
          action: 'query',
          generator: 'search',
          gsrsearch: `${title} India`,
          gsrlimit: '1',
          prop: 'pageimages',
          piprop: 'thumbnail',
          pithumbsize: '900',
          format: 'json',
        }).toString();

        const res = await fetch(searchUrl, {
          headers: { 'User-Agent': WIKI_UA },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          query?: {
            pages?: Record<string, { thumbnail?: { source?: string } }>;
          };
        };
        const thumb = Object.values(data.query?.pages || {})[0]?.thumbnail
          ?.source;
        if (thumb && thumb.startsWith('https://')) {
          const proxied = toProxiedImageUrl(thumb);
          result[title] = proxied;
          setImageCache(title, proxied);
        } else {
          setImageCache(title, '');
        }
      } catch {
        // Ignore single lookup failures cleanly
      }
    })
  );

  return result;
}

function setImageCache(title: string, url: string): void {
  const key = title.toLowerCase();
  if (imageCache.size >= 500) {
    const oldest = imageCache.keys().next().value;
    if (oldest) imageCache.delete(oldest);
  }
  imageCache.set(key, { url, ts: Date.now() });
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
}

export async function fetchLiveMarketPrices(
  p: TripParams,
  fallbackBaseNightly: number,
  fallbackKm: number,
  geminiApiKey?: string,
  stateName?: string
): Promise<LiveMarketQuote | null> {
  if (!geminiApiKey) return null;

  const cacheKey = `${p.origin.toLowerCase()}|${p.dest.toLowerCase()}|${p.start}`;
  const cached = marketQuoteCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < MARKET_TTL_MS) {
    return cached.quote;
  }

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const regionLabel =
    stateName && stateName.toLowerCase() !== p.dest.toLowerCase()
      ? `${p.dest} (${stateName})`
      : p.dest;

  const prompt =
    `Search current real-time Indian travel prices (in INR) for a trip from "${p.origin}" to "${regionLabel}" around ${p.start}.\n` +
    `Quote realistic current rates specifically for ${p.dest} rather than generic state-wide averages (for context, budget hotel baseline in ${p.dest} is roughly ₹${Math.round(
      fallbackBaseNightly * 1.05
    )}/night and road distance is ~${Math.round(fallbackKm)} km).\n` +
    `Return ONLY a raw JSON object with realistic current market rates (no markdown commentary outside JSON):\n` +
    `{\n` +
    `  "transport": {\n` +
    `    "Train": { "perPersonRoundTripInr": number, "hoursOneWay": number, "note": "short train class/route note" },\n` +
    `    "Bus": { "perPersonRoundTripInr": number, "hoursOneWay": number, "note": "short bus type note" },\n` +
    `    "Flight": { "perPersonRoundTripInr": number, "hoursOneWay": number, "note": "short airport/airline fare note" },\n` +
    `    "Car": { "perPersonRoundTripInr": number, "hoursOneWay": number, "note": "cab/highway note for 2-4 pax shared" }\n` +
    `  },\n` +
    `  "stays": {\n` +
    `    "Hostel": number,\n` +
    `    "Budget Hotel": number,\n` +
    `    "Standard Hotel": number,\n` +
    `    "Premium Hotel": number,\n` +
    `    "Resort": number\n` +
    `  },\n` +
    `  "dailyMealsPerPersonInr": number,\n` +
    `  "dailyLocalTransitPerPersonInr": number,\n` +
    `  "attractionEntryPerPersonInr": number,\n` +
    `  "marketNote": "One concise sentence citing current seasonal/route demand for ${p.dest}."\n` +
    `}\n` +
    `All stay values are current nightly rates in INR specifically for ${p.dest} around ${p.start}.`;

  let response;
  try {
    response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
      },
    });
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err || '');
    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
      throw err;
    }
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
    } catch {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
        });
      } catch {
        return null;
      }
    }
  }

  const parsed = extractJsonObject(response.text || '');
  if (!parsed) return null;

  const tRaw = (parsed.transport || {}) as Record<
    string,
    { perPersonRoundTripInr?: unknown; hoursOneWay?: unknown; note?: unknown }
  >;
  const sRaw = (parsed.stays || {}) as Record<string, unknown>;

  const rawChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: GroundSource[] = [];
  const seenUris = new Set<string>();
  for (const ch of rawChunks) {
    const web = ch.web;
    if (
      web?.uri &&
      web.uri.startsWith('https://') &&
      !seenUris.has(web.uri)
    ) {
      seenUris.add(web.uri);
      sources.push({
        title: (web.title || web.uri).slice(0, 90),
        uri: web.uri,
      });
      if (sources.length >= 5) break;
    }
  }

  const quote: LiveMarketQuote = {
    transport: {
      Train: {
        perPersonRoundTripInr: clampNum(
          tRaw.Train?.perPersonRoundTripInr,
          400,
          25000,
          Math.round(Math.max(500, fallbackKm * 1.5) * 2)
        ),
        hoursOneWay: clampNum(
          tRaw.Train?.hoursOneWay,
          1,
          60,
          Math.ceil(fallbackKm / 55 + 2)
        ),
        note:
          typeof tRaw.Train?.note === 'string'
            ? tRaw.Train.note.slice(0, 80)
            : 'Live 3AC / Chair Car benchmark',
      },
      Bus: {
        perPersonRoundTripInr: clampNum(
          tRaw.Bus?.perPersonRoundTripInr,
          400,
          20000,
          Math.round(Math.max(600, fallbackKm * 2.1) * 2)
        ),
        hoursOneWay: clampNum(
          tRaw.Bus?.hoursOneWay,
          1,
          65,
          Math.ceil(fallbackKm / 46 + 1)
        ),
        note:
          typeof tRaw.Bus?.note === 'string'
            ? tRaw.Bus.note.slice(0, 80)
            : 'Live AC Sleeper / Volvo benchmark',
      },
      Flight: {
        perPersonRoundTripInr: clampNum(
          tRaw.Flight?.perPersonRoundTripInr,
          3000,
          60000,
          Math.round(Math.max(4200, fallbackKm * 5.8) * 2)
        ),
        hoursOneWay: clampNum(
          tRaw.Flight?.hoursOneWay,
          1,
          16,
          Math.ceil(fallbackKm / 600 + 3)
        ),
        note:
          typeof tRaw.Flight?.note === 'string'
            ? tRaw.Flight.note.slice(0, 80)
            : 'Live economy return fare benchmark',
      },
      Car: {
        perPersonRoundTripInr: clampNum(
          tRaw.Car?.perPersonRoundTripInr,
          900,
          55000,
          Math.round(Math.max(1200, fallbackKm * 13) * 2)
        ),
        hoursOneWay: clampNum(
          tRaw.Car?.hoursOneWay,
          1,
          55,
          Math.ceil(fallbackKm / 48 + 1)
        ),
        note:
          typeof tRaw.Car?.note === 'string'
            ? tRaw.Car.note.slice(0, 80)
            : 'Live outstation cab round-trip',
      },
    },
    stays: {
      Hostel: clampNum(
        sRaw.Hostel,
        350,
        5000,
        Math.round(fallbackBaseNightly * 0.55)
      ),
      'Budget Hotel': clampNum(
        sRaw['Budget Hotel'],
        800,
        9000,
        Math.round(fallbackBaseNightly * 1.05)
      ),
      'Standard Hotel': clampNum(
        sRaw['Standard Hotel'],
        1600,
        18000,
        Math.round(fallbackBaseNightly * 1.75)
      ),
      'Premium Hotel': clampNum(
        sRaw['Premium Hotel'],
        3200,
        45000,
        Math.round(fallbackBaseNightly * 3.1)
      ),
      Resort: clampNum(
        sRaw.Resort,
        4500,
        75000,
        Math.round(fallbackBaseNightly * 4.5)
      ),
    },
    dailyMealsPerPersonInr: clampNum(parsed.dailyMealsPerPersonInr, 300, 4000, 650),
    dailyLocalTransitPerPersonInr: clampNum(
      parsed.dailyLocalTransitPerPersonInr,
      100,
      2500,
      300
    ),
    attractionEntryPerPersonInr: clampNum(
      parsed.attractionEntryPerPersonInr,
      0,
      2500,
      180
    ),
    marketNote:
      typeof parsed.marketNote === 'string' && parsed.marketNote.trim()
        ? parsed.marketNote.trim().slice(0, 220)
        : `Live market fares fetched for ${p.origin} to ${p.dest}.`,
    sources,
  };

  if (marketQuoteCache.size >= 150) {
    const oldest = marketQuoteCache.keys().next().value;
    if (oldest) marketQuoteCache.delete(oldest);
  }
  marketQuoteCache.set(cacheKey, { quote, ts: Date.now() });
  return quote;
}

const batchExploreInflight = new Map<string, Promise<void>>();

export async function prefetchBatchExploreMarketQuotes(
  origin: string,
  start: string,
  destinations: Array<{
    dest: string;
    stateName: string;
    fallbackBaseNightly: number;
    fallbackKm: number;
  }>,
  geminiApiKey?: string
): Promise<void> {
  if (!geminiApiKey || !destinations.length) return;

  const missing = destinations.filter((d) => {
    const cacheKey = `${origin.toLowerCase()}|${d.dest.toLowerCase()}|${start}`;
    const cached = marketQuoteCache.get(cacheKey);
    return !cached || Date.now() - cached.ts >= MARKET_TTL_MS;
  });

  if (!missing.length) return;

  const batchKey = `${origin.toLowerCase()}|${start}`;
  const existing = batchExploreInflight.get(batchKey);
  if (existing) {
    await existing;
    return;
  }

  const task = (async () => {
    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const destList = missing
      .map(
        (d) =>
          `- "${d.dest}" (${d.stateName}, ~${Math.round(
            d.fallbackKm
          )} km from ${origin}, base ₹${d.fallbackBaseNightly}/night)`
      )
      .join('\n');

    const prompt =
      `Search current Indian travel fares and seasonal hotel rates (in INR) for trips departing "${origin}" around ${start} to each destination below:\n` +
      `${destList}\n\n` +
      `Return ONLY a raw JSON object keyed by the exact destination name (no markdown commentary outside JSON). For EACH destination include:\n` +
      `{\n` +
      `  "<dest>": {\n` +
      `    "trainRt": number, "busRt": number, "flightRt": number, "carRt": number,\n` +
      `    "hostel": number, "budget": number, "standard": number, "premium": number, "resort": number,\n` +
      `    "meals": number, "local": number, "entry": number\n` +
      `  }\n` +
      `}\n` +
      `Where trainRt/busRt/flightRt/carRt are current per-person round-trip INR fares from ${origin}, hostel..resort are nightly INR hotel rates in that city, and meals/local/entry are daily per-person INR allowances.`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });
    } catch {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          config: { tools: [{ googleSearch: {} }] },
        });
      } catch {
        return;
      }
    }

    const parsed = extractJsonObject(response.text || '');
    if (!parsed) return;

    const rawChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources: GroundSource[] = [];
    const seenUris = new Set<string>();
    for (const ch of rawChunks) {
      const web = ch.web;
      if (
        web?.uri &&
        web.uri.startsWith('https://') &&
        !seenUris.has(web.uri)
      ) {
        seenUris.add(web.uri);
        sources.push({
          title: (web.title || web.uri).slice(0, 90),
          uri: web.uri,
        });
        if (sources.length >= 4) break;
      }
    }

    for (const d of missing) {
      const row = (parsed[d.dest] ||
        parsed[
          Object.keys(parsed).find(
            (k) => k.toLowerCase() === d.dest.toLowerCase()
          ) || ''
        ]) as Record<string, unknown> | undefined;
      if (!row || typeof row !== 'object') continue;

      const cacheKey = `${origin.toLowerCase()}|${d.dest.toLowerCase()}|${start}`;
      const km = d.fallbackKm;
      const base = d.fallbackBaseNightly;
      const quote: LiveMarketQuote = {
        transport: {
          Train: {
            perPersonRoundTripInr: clampNum(
              row.trainRt,
              400,
              25000,
              Math.round(Math.max(500, km * 1.5) * 2)
            ),
            hoursOneWay: Math.ceil(km / 55 + 2),
          },
          Bus: {
            perPersonRoundTripInr: clampNum(
              row.busRt,
              400,
              20000,
              Math.round(Math.max(600, km * 2.1) * 2)
            ),
            hoursOneWay: Math.ceil(km / 46 + 1),
          },
          Flight: {
            perPersonRoundTripInr: clampNum(
              row.flightRt,
              3000,
              60000,
              Math.round(Math.max(4200, km * 5.8) * 2)
            ),
            hoursOneWay: Math.ceil(km / 600 + 3),
          },
          Car: {
            perPersonRoundTripInr: clampNum(
              row.carRt,
              900,
              55000,
              Math.round(Math.max(1200, km * 13) * 2)
            ),
            hoursOneWay: Math.ceil(km / 48 + 1),
          },
        },
        stays: {
          Hostel: clampNum(row.hostel, 350, 5000, Math.round(base * 0.55)),
          'Budget Hotel': clampNum(
            row.budget,
            800,
            9000,
            Math.round(base * 1.05)
          ),
          'Standard Hotel': clampNum(
            row.standard,
            1600,
            18000,
            Math.round(base * 1.75)
          ),
          'Premium Hotel': clampNum(
            row.premium,
            3200,
            45000,
            Math.round(base * 3.1)
          ),
          Resort: clampNum(row.resort, 4500, 75000, Math.round(base * 4.5)),
        },
        dailyMealsPerPersonInr: clampNum(row.meals, 300, 4000, 650),
        dailyLocalTransitPerPersonInr: clampNum(row.local, 100, 2500, 300),
        attractionEntryPerPersonInr: clampNum(row.entry, 0, 2500, 180),
        marketNote: `Seasonal rates updated for ${d.dest} (${d.stateName}).`,
        sources,
      };
      if (marketQuoteCache.size >= 150) {
        const oldest = marketQuoteCache.keys().next().value;
        if (oldest) marketQuoteCache.delete(oldest);
      }
      marketQuoteCache.set(cacheKey, { quote, ts: Date.now() });
    }
  })().finally(() => {
    batchExploreInflight.delete(batchKey);
  });

  batchExploreInflight.set(batchKey, task);
  await task;
}

const routeCache = new Map<
  string,
  {
    geometry: { type: 'LineString'; coordinates: number[][] };
    distance: number;
    duration: number;
    ts: number;
  }
>();
const ROUTE_TTL_MS = 24 * 60 * 60 * 1000;

export async function fetchDrivingRoute(coordsParam: string): Promise<{
  geometry: { type: 'LineString'; coordinates: number[][] };
  distance: number;
  duration: number;
  provider: 'osrm' | 'straight';
}> {
  const pairs = coordsParam
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (pairs.length < 2) {
    throw new Error('At least two coordinates are required.');
  }

  const parsedPairs: Array<[number, number]> = [];
  for (const pair of pairs) {
    const [lonStr, latStr] = pair.split(',');
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (
      !Number.isFinite(lon) ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      throw new Error('Invalid route coordinates.');
    }
    parsedPairs.push([Number(lon.toFixed(5)), Number(lat.toFixed(5))]);
  }

  const normalized = parsedPairs.map(([lon, lat]) => `${lon},${lat}`).join(';');
  const cached = routeCache.get(normalized);
  if (cached && Date.now() - cached.ts < ROUTE_TTL_MS) {
    return {
      geometry: cached.geometry,
      distance: cached.distance,
      duration: cached.duration,
      provider: 'osrm',
    };
  }

  const providers = [
    `https://router.project-osrm.org/route/v1/driving/${normalized}?overview=full&geometries=geojson`,
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${normalized}?overview=full&geometries=geojson`,
  ];

  for (const url of providers) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': WIKI_UA },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        routes?: Array<{
          geometry?: { type?: string; coordinates?: number[][] };
          distance?: number;
          duration?: number;
        }>;
      };
      const route = data.routes?.[0];
      if (
        route?.geometry?.type === 'LineString' &&
        Array.isArray(route.geometry.coordinates) &&
        route.geometry.coordinates.length >= 2 &&
        typeof route.distance === 'number' &&
        typeof route.duration === 'number'
      ) {
        const entry = {
          geometry: {
            type: 'LineString' as const,
            coordinates: route.geometry.coordinates,
          },
          distance: route.distance,
          duration: route.duration,
          ts: Date.now(),
        };
        if (routeCache.size >= 300) {
          const oldest = routeCache.keys().next().value;
          if (oldest) routeCache.delete(oldest);
        }
        routeCache.set(normalized, entry);
        return {
          geometry: entry.geometry,
          distance: entry.distance,
          duration: entry.duration,
          provider: 'osrm',
        };
      }
    } catch {
      // Try next routing provider
    }
  }

  // Fallback road-estimate calculation using haversine distance between waypoints
  let totalMeters = 0;
  const rad = Math.PI / 180;
  for (let i = 1; i < parsedPairs.length; i++) {
    const [lon1, lat1] = parsedPairs[i - 1];
    const [lon2, lat2] = parsedPairs[i];
    const h =
      Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
      Math.cos(lat1 * rad) *
        Math.cos(lat2 * rad) *
        Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
    totalMeters += 12742000 * Math.asin(Math.sqrt(h)) * 1.25;
  }

  return {
    geometry: {
      type: 'LineString',
      coordinates: parsedPairs,
    },
    distance: Math.round(totalMeters),
    duration: Math.round((totalMeters / 1000 / 32) * 3600),
    provider: 'straight',
  };
}
