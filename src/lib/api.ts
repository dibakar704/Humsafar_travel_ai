import type {
  AgentChatMessage,
  GroundSource,
  TripParams,
  TripResult,
  WeatherInfo,
} from '../types/trip';

export async function requestTripPlan(
  p: TripParams,
  msg?: string,
  options: { livePricing?: boolean; liveImages?: boolean } = {}
): Promise<TripResult> {
  const res = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p,
      msg,
      livePricing: options.livePricing ?? true,
      liveImages: options.liveImages ?? true,
    }),
  });

  const data = (await res.json()) as TripResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Trip planning failed. Please retry.');
  }
  return data;
}

export async function requestExploreQuotes(
  packages: TripParams[]
): Promise<TripResult[]> {
  const res = await fetch('/api/explore-quotes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packages }),
  });

  const data = (await res.json()) as { quotes?: TripResult[]; error?: string };
  if (!res.ok || !data.quotes) {
    throw new Error(data.error || 'Unable to calculate trip prices.');
  }
  return data.quotes;
}

export async function requestAgentReply(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentTrip?: TripParams | null;
}): Promise<{
  reply: string;
  updatedTrip?: TripResult;
  sources: GroundSource[];
}> {
  const res = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as {
    reply?: string;
    updatedTrip?: TripResult;
    sources?: GroundSource[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Humsafar AI could not respond right now.');
  }
  return {
    reply: data.reply || '',
    updatedTrip: data.updatedTrip,
    sources: data.sources || [],
  };
}

export async function requestLiveImages(
  places: string[]
): Promise<Record<string, string>> {
  const clean = [...new Set(places.map((p) => p.trim()).filter(Boolean))];
  if (!clean.length) return {};
  const params = new URLSearchParams({ places: clean.join('|') });
  const res = await fetch(`/api/images?${params.toString()}`);
  if (!res.ok) return {};
  const data = (await res.json()) as { images?: Record<string, string> };
  return data.images || {};
}

export async function requestWeather(
  lat: number,
  lon: number
): Promise<WeatherInfo> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
  });
  const res = await fetch(`/api/weather?${params.toString()}`);
  const data = (await res.json()) as WeatherInfo & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Weather is unavailable. Try again shortly.');
  }
  return data;
}

export async function requestDrivingRoute(
  coords: Array<[number, number]>
): Promise<{
  geometry: { type: 'LineString'; coordinates: number[][] };
  distance: number;
  duration: number;
  provider: 'osrm' | 'straight';
}> {
  const param = coords.map(([lat, lon]) => `${lon},${lat}`).join(';');
  const res = await fetch(`/api/route?coords=${encodeURIComponent(param)}`);
  if (!res.ok) {
    throw new Error('Route lookup unavailable.');
  }
  return (await res.json()) as {
    geometry: { type: 'LineString'; coordinates: number[][] };
    distance: number;
    duration: number;
    provider: 'osrm' | 'straight';
  };
}

export function formatTripDate(startIso: string, dayOffset: number): string {
  const d = new Date(`${startIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function describeTripDelta(a: TripResult, b: TripResult): string {
  const keys: Array<keyof TripParams> = [
    'dest',
    'origin',
    'travelers',
    'start',
    'stay',
    'transport',
    'pace',
    'budget',
    'days',
    'economy',
  ];
  const delta = keys
    .filter((k) => a.p[k] !== b.p[k])
    .map((k) =>
      k === 'economy'
        ? 'Reduced daily allowances'
        : `${k} changed to ${String(b.p[k])}`
    );

  if (
    JSON.stringify(a.p.include) !== JSON.stringify(b.p.include) ||
    JSON.stringify(a.p.omit) !== JSON.stringify(b.p.omit)
  ) {
    delta.push('Updated stops on your itinerary');
  }
  if (JSON.stringify(a.p.interests) !== JSON.stringify(b.p.interests)) {
    delta.push('Updated travel interests');
  }
  if (JSON.stringify(a.p.excluded) !== JSON.stringify(b.p.excluded)) {
    delta.push('Updated activity exclusions');
  }
  if (a.h.pick.type !== b.h.pick.type && b.h.pick.type === 'Hostel') {
    delta.push('Hostel beds replace private rooms');
  }
  return (
    delta.join(' · ') ||
    'Reviewed current preferences and rebuilt the daily schedule.'
  );
}

export function exportItineraryText(
  r: TripResult,
  formatMoney: (v: number) => string
): void {
  const W = 72;
  const line = (ch = '─') => ch.repeat(W);
  const dbl = (ch = '═') => ch.repeat(W);
  const padR = (str: string, len: number) =>
    str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
  const padL = (str: string, len: number) =>
    str.length >= len ? str.slice(0, len) : ' '.repeat(len - str.length) + str;
  const boxRow = (text: string) => `║  ${padR(text, W - 4)}  ║`;

  const startDate = formatTripDate(r.p.start, 0);
  const endDate = formatTripDate(r.p.start, Math.max(0, r.p.days - 1));
  const destLabel =
    r.stateName && r.stateName !== r.p.dest
      ? `${r.p.dest}, ${r.stateName}`
      : r.p.dest;
  const perPerson = r.b.total / Math.max(1, r.p.travelers);
  const perDay = r.b.total / Math.max(1, r.p.days);
  const budgetTargetInr = r.p.budget / (r.rate || 1);
  const diffInr = budgetTargetInr - r.b.total;
  const budgetStatus =
    diffInr >= 0
      ? `Under budget by ${formatMoney(diffInr)}`
      : `Over budget by ${formatMoney(Math.abs(diffInr))}`;

  const out: string[] = [
    `╔${dbl('═')}╗`,
    boxRow('HUMSAFAR AI  ·  CURATED INDIA TRAVEL ITINERARY'),
    `╠${dbl('═')}╣`,
    boxRow(`ROUTE       : ${r.p.origin}  ──►  ${destLabel}`),
    boxRow(`DATES       : ${startDate} to ${endDate}  (${r.p.days} days / ${Math.max(1, r.p.days - 1)} nights)`),
    boxRow(`TRAVELERS   : ${r.p.travelers} ${r.p.travelers === 1 ? 'traveler' : 'travelers'}  ·  ${r.p.pace} pace`),
    boxRow(`INTERESTS   : ${r.p.interests.join(', ') || 'General sightseeing'}`),
    boxRow(`EST. TOTAL  : ${formatMoney(r.b.total)}  (${formatMoney(perPerson)} / person  ·  ${formatMoney(perDay)} / day)`),
    boxRow(`TARGET      : ${formatMoney(budgetTargetInr)}  (${budgetStatus})`),
    `╚${dbl('═')}╝`,
    '',
    '1. JOURNEY & ACCOMMODATION SUMMARY',
    line(),
    `  • Transport Selected : ${r.t.pick.mode} (~${r.t.pick.hours} hrs each way) — ${formatMoney(r.t.pick.cost)} round-trip`,
    ...(r.t.pick.sourceNote ? [`    Note               : ${r.t.pick.sourceNote}`] : []),
    `  • Arrival Hub        : ${r.hub[0]} (${r.hub[1].toFixed(4)}, ${r.hub[2].toFixed(4)})`,
    `  • Stay Tier Selected : ${r.h.pick.type} in ${r.h.pick.name}`,
    `  • Nightly / Stay Est : ${formatMoney(r.h.pick.rate)} / night  •  Total ${formatMoney(r.h.pick.cost)}`,
    '',
    '  Transport Options Compared:',
    ...r.t.offers.map(
      (o) =>
        `    ${o.mode === r.t.pick.mode ? '★' : '·'} ${padR(o.mode, 10)} ${padR(`~${o.hours} hrs each way`, 18)} ${padL(formatMoney(o.cost), 14)}`
    ),
    '',
    '  Stay Options Compared:',
    ...r.h.offers.map(
      (o) =>
        `    ${o.type === r.h.pick.type ? '★' : '·'} ${padR(o.type, 16)} ${padR(`${formatMoney(o.rate)}/night`, 16)} ${padL(formatMoney(o.cost), 14)}`
    ),
    '',
    '2. DAY-BY-DAY SCHEDULE',
    line(),
  ];

  const lunchSlots = ['12:15', '12:30', '12:45'];
  const dinnerSlots = ['18:30', '19:00', '19:15'];

  for (let i = 0; i < r.d.length; i++) {
    const d = r.d[i];
    const daySpend =
      d.visits.reduce((s, v) => s + v.cost, 0) +
      d.meals +
      d.local +
      120 * r.p.travelers +
      (i < r.p.days - 1 ? r.h.pick.cost / Math.max(1, r.p.days - 1) : 0) +
      (i === 0 ? r.t.pick.cost : 0);

    const headerTitle = ` DAY ${d.day}  ·  ${formatTripDate(r.p.start, i)} `;
    const spendTag = ` Est. Day Spend: ${formatMoney(daySpend)} `;
    const dashes = Math.max(2, W - headerTitle.length - spendTag.length - 4);
    out.push(`┌─${headerTitle}${'─'.repeat(dashes)}${spendTag}─┐`);

    const timeline = [
      ...d.visits.map((v) => ({
        time: v.time,
        label: v.name,
        meta: `${v.category} · ${v.minutes} min · ${v.cost === 0 ? 'Free entry' : formatMoney(v.cost)}`,
      })),
      {
        time: lunchSlots[i % lunchSlots.length],
        label: 'Lunch & mid-day transit break',
        meta: `Meals allowance ${formatMoney(d.meals)}/day`,
      },
      {
        time: dinnerSlots[i % dinnerSlots.length],
        label: 'Local dinner & evening leisure',
        meta: `Local transit allowance ${formatMoney(d.local)}/day`,
      },
    ].sort((a, b) => a.time.localeCompare(b.time));

    if (d.visits.length === 0) {
      out.push(`│  [Flexible]  Open exploration & rest day`);
    }
    for (const item of timeline) {
      out.push(`│  [${item.time}]  ${item.label}`);
      out.push(`│            └─ ${item.meta}`);
    }
    out.push(`└${'─'.repeat(W)}┘`);
    out.push('');
  }

  out.push('3. BUDGET ALLOCATION');
  out.push(line());
  for (const [k, v] of Object.entries(r.b.parts)) {
    const pct = r.b.total > 0 ? Math.round((v / r.b.total) * 100) : 0;
    const filled = Math.round((pct / 100) * 16);
    const bar = '█'.repeat(filled) + '░'.repeat(16 - filled);
    out.push(
      `  ${padR(k, 18)} ${padL(formatMoney(v), 12)}   [${bar}] ${padL(`${pct}%`, 4)}`
    );
  }
  out.push(line('─'));
  out.push(`  ${padR('TOTAL ESTIMATE', 18)} ${padL(formatMoney(r.b.total), 12)}`);
  out.push('');

  out.push('4. TRAVEL NOTES & PRE-TRIP CHECKLIST');
  out.push(line());
  if (r.p.notes) {
    out.push(`  Special Notes: ${r.p.notes}`);
    out.push('');
  }
  for (const w of r.warnings) {
    out.push(`  • ${w}`);
  }
  out.push('');
  out.push('  Checklist:');
  out.push('    [ ] Confirm transport tickets (PNR / boarding pass) & govt photo ID');
  out.push('    [ ] Verify stay check-in timings & local attraction weekly off-days');
  out.push('    [ ] Save offline maps & emergency contacts for your destination');
  out.push('    [ ] Check local weather forecast 48 hours prior to departure');
  out.push('');
  out.push(dbl('═'));
  out.push('  Generated by Humsafar AI  ·  Pan-India Trip Planner');
  out.push(dbl('═'));

  const blob = new Blob([out.join('\n')], {
    type: 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HumsafarAI-${r.p.dest.toLowerCase().replace(/\s+/g, '-')}-itinerary.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeSameOriginImageUrl(src: string): string {
  const trimmed = src.trim();
  if (!trimmed) return '/assets/aistudio/hero_ba63b1b7.jpg';
  if (trimmed.startsWith('/') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return `/api/photo?url=${encodeURIComponent(trimmed)}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read image blob'));
      }
    };
    reader.onerror = () => reject(new Error('Image conversion error'));
    reader.readAsDataURL(blob);
  });
}

async function imageUrlToEmbeddedDataUrl(src: string): Promise<string | null> {
  try {
    const fetchUrl = normalizeSameOriginImageUrl(src);
    if (fetchUrl.startsWith('data:')) return fetchUrl;
    const res = await fetch(fetchUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;

    try {
      const bitmap = await createImageBitmap(blob);
      const maxW = 900;
      const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close();
        return canvas.toDataURL('image/jpeg', 0.82);
      }
      bitmap.close();
    } catch {
      // Fall back to raw blob conversion if canvas resize is unavailable
    }

    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

export async function exportItineraryWithImages(
  r: TripResult,
  formatMoney: (v: number) => string,
  options: {
    heroSrc: string;
    attractionPhotos: Record<string, { src: string; caption: string; location: string }>;
    galleryPhotos: Array<{ src: string; caption: string; location: string }>;
  }
): Promise<void> {
  const uniqueSources = new Set<string>([options.heroSrc]);
  for (const g of options.galleryPhotos) {
    if (g.src) uniqueSources.add(g.src);
  }
  for (const day of r.d) {
    for (const v of day.visits) {
      if (v.photoUrl) uniqueSources.add(v.photoUrl);
      const mapped = options.attractionPhotos[v.name]?.src;
      if (mapped) uniqueSources.add(mapped);
    }
  }

  const embeddedMap = new Map<string, string>();
  const srcList = Array.from(uniqueSources);
  await Promise.all(
    srcList.map(async (src) => {
      const dataUrl = await imageUrlToEmbeddedDataUrl(src);
      if (dataUrl) {
        embeddedMap.set(src, dataUrl);
      }
    })
  );

  const fallbackEmbedded =
    embeddedMap.get(options.heroSrc) ||
    (await imageUrlToEmbeddedDataUrl('/assets/aistudio/hero_ba63b1b7.jpg')) ||
    '';

  const getEmbedded = (src?: string): string =>
    (src && embeddedMap.get(src)) || fallbackEmbedded;

  const startDate = formatTripDate(r.p.start, 0);
  const endDate = formatTripDate(r.p.start, Math.max(0, r.p.days - 1));
  const destLabel =
    r.stateName && r.stateName !== r.p.dest
      ? `${r.p.dest}, ${r.stateName}`
      : r.p.dest;
  const perPerson = r.b.total / Math.max(1, r.p.travelers);
  const perDay = r.b.total / Math.max(1, r.p.days);
  const budgetTargetInr = r.p.budget / (r.rate || 1);
  const diffInr = budgetTargetInr - r.b.total;
  const budgetStatus =
    diffInr >= 0
      ? `Under budget by ${formatMoney(diffInr)}`
      : `Over budget by ${formatMoney(Math.abs(diffInr))}`;

  const lunchSlots = ['12:15', '12:30', '12:45'];
  const dinnerSlots = ['18:30', '19:00', '19:15'];

  const daysHtml = r.d
    .map((d, i) => {
      const daySpend =
        d.visits.reduce((s, v) => s + v.cost, 0) +
        d.meals +
        d.local +
        120 * r.p.travelers +
        (i < r.p.days - 1 ? r.h.pick.cost / Math.max(1, r.p.days - 1) : 0) +
        (i === 0 ? r.t.pick.cost : 0);

      const photoStop = d.visits.find(
        (v) => v.photoUrl || options.attractionPhotos[v.name]
      );
      const dayImgSrc = getEmbedded(
        photoStop?.photoUrl ||
          (photoStop ? options.attractionPhotos[photoStop.name]?.src : undefined) ||
          options.heroSrc
      );
      const dayCaption = photoStop
        ? options.attractionPhotos[photoStop.name]?.caption || photoStop.name
        : destLabel;

      const timeline = [
        ...d.visits.map((v) => ({
          time: v.time,
          label: v.name,
          meta: `${v.category} · ${v.minutes} min · ${
            v.cost === 0 ? 'Free entry' : formatMoney(v.cost)
          }`,
        })),
        {
          time: lunchSlots[i % lunchSlots.length],
          label: 'Lunch & mid-day transit break',
          meta: `Meals allowance ${formatMoney(d.meals)}/day`,
        },
        {
          time: dinnerSlots[i % dinnerSlots.length],
          label: 'Local dinner & evening leisure',
          meta: `Local transit allowance ${formatMoney(d.local)}/day`,
        },
      ].sort((a, b) => a.time.localeCompare(b.time));

      const stopThumbs = d.visits
        .map((v) => {
          const src = v.photoUrl || options.attractionPhotos[v.name]?.src;
          if (!src) return '';
          return `
            <div class="stop-thumb">
              <img src="${getEmbedded(src)}" alt="${escapeHtml(v.name)}" />
              <div class="stop-thumb-meta">
                <strong>${escapeHtml(v.name)}</strong>
                <span>${escapeHtml(v.time)} · ${escapeHtml(
                  v.cost === 0 ? 'Free entry' : formatMoney(v.cost)
                )}</span>
              </div>
            </div>`;
        })
        .filter(Boolean)
        .join('');

      return `
        <article class="day-card">
          <div class="day-grid">
            <div class="day-content">
              <div class="day-header">
                <div>
                  <div class="eyebrow">Day ${d.day} · ${escapeHtml(formatTripDate(r.p.start, i))}</div>
                  <h3>${escapeHtml(d.visits[0]?.name || 'Free exploration & leisure')}</h3>
                </div>
                <div class="day-spend">Est. day spend <strong>${escapeHtml(formatMoney(daySpend))}</strong></div>
              </div>
              <ul class="timeline">
                ${timeline
                  .map(
                    (item) => `
                  <li>
                    <span class="time">${escapeHtml(item.time)}</span>
                    <div>
                      <div class="slot-title">${escapeHtml(item.label)}</div>
                      <div class="slot-meta">${escapeHtml(item.meta)}</div>
                    </div>
                  </li>`
                  )
                  .join('')}
              </ul>
            </div>
            <figure class="day-photo">
              <img src="${dayImgSrc}" alt="${escapeHtml(dayCaption)}" />
              <figcaption>${escapeHtml(dayCaption)}</figcaption>
            </figure>
          </div>
          ${stopThumbs ? `<div class="stop-thumbs-row">${stopThumbs}</div>` : ''}
        </article>`;
    })
    .join('');

  const budgetRows = Object.entries(r.b.parts)
    .map(([cat, amt]) => {
      const pct = r.b.total > 0 ? Math.round((amt / r.b.total) * 100) : 0;
      return `
        <div class="budget-row">
          <div class="budget-row-top">
            <span>${escapeHtml(cat)}</span>
            <strong>${escapeHtml(formatMoney(amt))} <small>(${pct}%)</small></strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    })
    .join('');

  const galleryHtml = options.galleryPhotos
    .slice(0, 9)
    .map(
      (photo) => `
      <figure class="gallery-card">
        <img src="${getEmbedded(photo.src)}" alt="${escapeHtml(photo.caption)}" />
        <figcaption>
          <strong>${escapeHtml(photo.caption)}</strong>
          <span>${escapeHtml(photo.location)}</span>
        </figcaption>
      </figure>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Humsafar AI · ${escapeHtml(r.p.origin)} to ${escapeHtml(r.p.dest)} Itinerary</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page { max-width: 960px; margin: 0 auto; padding: 24px 16px 48px; }
    .toolbar {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      margin-bottom: 16px;
    }
    .brand { font-weight: 800; font-size: 16px; color: #1d4ed8; letter-spacing: -0.02em; }
    .print-btn {
      background: #1d4ed8; color: #fff; border: none; border-radius: 8px;
      padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer;
    }
    .hero {
      position: relative; border-radius: 16px; overflow: hidden;
      background: #0f172a; color: #fff; margin-bottom: 20px;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);
    }
    .hero img { width: 100%; height: 320px; object-fit: cover; display: block; opacity: 0.72; }
    .hero-overlay {
      position: absolute; inset: 0;
      background: linear-gradient(180deg, rgba(15,23,42,0.18) 0%, rgba(15,23,42,0.88) 100%);
      padding: 28px; display: flex; flex-direction: column; justify-content: flex-end;
    }
    .hero-badge { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #93c5fd; }
    .hero h1 { margin: 6px 0; font-size: 32px; line-height: 1.15; letter-spacing: -0.02em; }
    .hero-meta { font-size: 14px; color: #e2e8f0; margin: 0; }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px;
    }
    .kpi {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px;
    }
    .kpi span { display: block; font-size: 12px; color: #64748b; }
    .kpi strong { display: block; margin-top: 4px; font-size: 18px; color: #0f172a; }
    .kpi small { display: block; margin-top: 2px; font-size: 11px; color: #475569; }
    .section {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px;
      padding: 20px 22px; margin-bottom: 18px;
    }
    .section h2 { margin: 0 0 14px; font-size: 18px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
    .two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid #f1f5f9; }
    th { font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.04em; }
    tr.selected { background: #eff6ff; font-weight: 600; }
    .day-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px;
      padding: 20px; margin-bottom: 16px; break-inside: avoid;
    }
    .day-grid { display: grid; grid-template-columns: 1.45fr 1fr; gap: 18px; align-items: start; }
    .day-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
    .eyebrow { font-size: 12px; font-weight: 600; color: #1d4ed8; }
    .day-header h3 { margin: 2px 0 0; font-size: 18px; }
    .day-spend { font-size: 12px; color: #475569; white-space: nowrap; }
    .timeline { list-style: none; padding: 0; margin: 0; border-top: 1px solid #f1f5f9; }
    .timeline li { display: flex; gap: 14px; padding: 9px 0; border-bottom: 1px solid #f1f5f9; }
    .time { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; font-weight: 700; color: #1e293b; width: 46px; flex-shrink: 0; }
    .slot-title { font-size: 14px; font-weight: 600; color: #0f172a; }
    .slot-meta { font-size: 12px; color: #64748b; }
    .day-photo { margin: 0; border-radius: 10px; overflow: hidden; border: 1px solid #e2e8f0; background: #f8fafc; }
    .day-photo img { width: 100%; height: 190px; object-fit: cover; display: block; }
    .day-photo figcaption { padding: 8px 10px; font-size: 12px; font-weight: 600; color: #334155; }
    .stop-thumbs-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; margin-top: 14px; padding-top: 14px; border-top: 1px solid #f1f5f9; }
    .stop-thumb { display: flex; align-items: center; gap: 10px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px; background: #f8fafc; }
    .stop-thumb img { width: 54px; height: 54px; border-radius: 8px; object-fit: cover; flex-shrink: 0; }
    .stop-thumb-meta { min-width: 0; }
    .stop-thumb-meta strong { display: block; font-size: 12px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .stop-thumb-meta span { font-size: 11px; color: #64748b; }
    .budget-row { margin-bottom: 12px; }
    .budget-row-top { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
    .bar-track { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; background: #1d4ed8; border-radius: 999px; }
    .gallery-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .gallery-card { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #f8fafc; }
    .gallery-card img { width: 100%; height: 140px; object-fit: cover; display: block; }
    .gallery-card figcaption { padding: 8px 10px; }
    .gallery-card strong { display: block; font-size: 12px; color: #0f172a; }
    .gallery-card span { font-size: 11px; color: #64748b; }
    .checklist { margin: 10px 0 0; padding-left: 20px; font-size: 13px; color: #334155; }
    .checklist li { margin-bottom: 6px; }
    .footer { text-align: center; font-size: 12px; color: #64748b; margin-top: 24px; }
    @media (max-width: 720px) {
      .kpi-grid, .two-col, .day-grid, .gallery-grid { grid-template-columns: 1fr; }
      .hero img { height: 240px; }
    }
    @media print {
      body { background: #fff; }
      .toolbar { display: none; }
      .page { padding: 0; }
    }
  </style>
</head>
<body>
  <main class="page">
    <div class="toolbar">
      <div class="brand">Humsafar AI · Visual Travel Dossier</div>
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>

    <header class="hero">
      <img src="${getEmbedded(options.heroSrc)}" alt="${escapeHtml(destLabel)}" />
      <div class="hero-overlay">
        <div class="hero-badge">Curated India Travel Itinerary</div>
        <h1>${escapeHtml(r.p.origin)} → ${escapeHtml(destLabel)}</h1>
        <p class="hero-meta">
          ${escapeHtml(startDate)} – ${escapeHtml(endDate)} · ${r.p.days} days · ${r.p.travelers} ${
            r.p.travelers === 1 ? 'traveler' : 'travelers'
          } · ${escapeHtml(r.p.pace)} pace · Interests: ${escapeHtml(
            r.p.interests.join(', ') || 'General'
          )}
        </p>
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi">
        <span>Estimated total</span>
        <strong>${escapeHtml(formatMoney(r.b.total))}</strong>
        <small>${escapeHtml(formatMoney(perPerson))} / person · ${escapeHtml(formatMoney(perDay))} / day</small>
      </div>
      <div class="kpi">
        <span>Target budget</span>
        <strong>${escapeHtml(formatMoney(budgetTargetInr))}</strong>
        <small>${escapeHtml(budgetStatus)}</small>
      </div>
      <div class="kpi">
        <span>Transport</span>
        <strong>${escapeHtml(r.t.pick.mode)}</strong>
        <small>~${r.t.pick.hours} hrs each way · ${escapeHtml(formatMoney(r.t.pick.cost))}</small>
      </div>
      <div class="kpi">
        <span>Accommodation</span>
        <strong>${escapeHtml(r.h.pick.type)}</strong>
        <small>${escapeHtml(formatMoney(r.h.pick.rate))}/night · ${escapeHtml(formatMoney(r.h.pick.cost))} total</small>
      </div>
    </section>

    <section class="section">
      <h2>Journey &amp; Accommodation Comparison</h2>
      <div class="two-col">
        <div>
          <table>
            <thead><tr><th>Mode</th><th>Each way</th><th>Round trip</th></tr></thead>
            <tbody>
              ${r.t.offers
                .map(
                  (o) => `
                <tr class="${o.mode === r.t.pick.mode ? 'selected' : ''}">
                  <td>${escapeHtml(o.mode)}${o.mode === r.t.pick.mode ? ' (Selected)' : ''}</td>
                  <td>~${o.hours} hrs</td>
                  <td>${escapeHtml(formatMoney(o.cost))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div>
          <table>
            <thead><tr><th>Stay tier</th><th>Nightly</th><th>Total stay</th></tr></thead>
            <tbody>
              ${r.h.offers
                .map(
                  (o) => `
                <tr class="${o.type === r.h.pick.type ? 'selected' : ''}">
                  <td>${escapeHtml(o.type)}${o.type === r.h.pick.type ? ' (Selected)' : ''}</td>
                  <td>${escapeHtml(formatMoney(o.rate))}</td>
                  <td>${escapeHtml(formatMoney(o.cost))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
      <p style="margin:12px 0 0; font-size:12px; color:#64748b;">
        Arrival Hub: ${escapeHtml(r.hub[0])} (${r.hub[1].toFixed(4)}, ${r.hub[2].toFixed(4)}) · Stay Area: ${escapeHtml(r.h.pick.name)}
      </p>
    </section>

    <section style="margin-bottom:18px;">
      <h2 style="font-size:18px; margin:0 0 12px;">Day-by-Day Visual Schedule</h2>
      ${daysHtml}
    </section>

    ${
      options.galleryPhotos.length > 0
        ? `
    <section class="section">
      <h2>Destination Photo Gallery</h2>
      <div class="gallery-grid">${galleryHtml}</div>
    </section>`
        : ''
    }

    <section class="section">
      <h2>Budget Breakdown</h2>
      ${budgetRows}
    </section>

    <section class="section">
      <h2>Travel Notes &amp; Pre-Trip Checklist</h2>
      ${
        r.p.notes
          ? `<p style="font-size:13px; margin:0 0 10px;"><strong>Special Notes:</strong> ${escapeHtml(r.p.notes)}</p>`
          : ''
      }
      ${r.warnings.map((w) => `<p style="font-size:13px; color:#475569; margin:4px 0;">• ${escapeHtml(w)}</p>`).join('')}
      <ul class="checklist">
        <li>Confirm transport tickets (PNR / boarding pass) &amp; government photo ID</li>
        <li>Verify stay check-in timings &amp; local attraction weekly closing days</li>
        <li>Save offline maps &amp; emergency numbers for ${escapeHtml(destLabel)}</li>
        <li>Check 48-hour weather forecast before departure</li>
      </ul>
    </section>

    <div class="footer">Generated by Humsafar AI · Pan-India Trip Planner</div>
  </main>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HumsafarAI-${r.p.dest.toLowerCase().replace(/\s+/g, '-')}-itinerary.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type { AgentChatMessage };
