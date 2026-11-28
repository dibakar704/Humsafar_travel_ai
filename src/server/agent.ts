import {
  type Content,
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import type {
  AgentChatMessage,
  GroundSource,
  StayType,
  TransportMode,
  TravelPace,
  TripParams,
  TripResult,
} from '../types/trip.ts';
import {
  fetchWeatherForCoords,
  generateTripResult,
  mapPlannerError,
  resolveCity,
} from './planner.ts';

const planOrModifyTripDecl: FunctionDeclaration = {
  name: 'plan_or_modify_trip',
  description:
    'Creates a new Indian travel itinerary or modifies the user active trip (origin, destination state/city, dates, days, travelers, budget, currency, transport, stay tier, pace, interests, notes). Call this ONLY when the user wants to plan, generate, build, or change a trip itinerary.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      origin: { type: Type.STRING, description: 'Departure Indian city, e.g. Mumbai or Delhi' },
      dest: {
        type: Type.STRING,
        description: 'Destination Indian state or city, e.g. Sikkim, Goa, Leh, Meghalaya, Jaipur, Kerala',
      },
      start: { type: Type.STRING, description: 'Start date in YYYY-MM-DD format' },
      days: { type: Type.INTEGER, description: 'Trip length in days (1-30)' },
      travelers: { type: Type.INTEGER, description: 'Number of travelers (1-25)' },
      budget: { type: Type.NUMBER, description: 'Target total budget in chosen currency' },
      currency: { type: Type.STRING, description: 'INR, USD, or EUR' },
      transport: {
        type: Type.STRING,
        description: 'Train, Bus, Car, Flight, or No preference',
      },
      stay: {
        type: Type.STRING,
        description: 'Hostel, Budget Hotel, Standard Hotel, Premium Hotel, or Resort',
      },
      pace: { type: Type.STRING, description: 'Relaxed, Balanced, or Packed' },
      interests: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          'Subset of Beaches, Nature, Food, History, Adventure, Culture, Shopping, Nightlife',
      },
      economy: { type: Type.BOOLEAN },
      notes: { type: Type.STRING },
    },
  },
};

const getDestinationWeatherDecl: FunctionDeclaration = {
  name: 'get_destination_weather',
  description:
    'Fetches live current temperature and wind conditions for an Indian destination city or state.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      place: { type: Type.STRING, description: 'Indian city or state name' },
    },
    required: ['place'],
  },
};

function defaultSeedParams(): TripParams {
  return {
    origin: 'Mumbai',
    dest: 'Goa',
    days: 4,
    start: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    travelers: 2,
    budget: 25000,
    currency: 'INR',
    transport: 'No preference',
    stay: 'Budget Hotel',
    pace: 'Balanced',
    interests: ['Beaches', 'Food', 'Nature', 'Culture'],
    notes: '',
  };
}

function collectSources(
  response: {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  },
  existing: GroundSource[] = []
): GroundSource[] {
  const seen = new Set(existing.map((s) => s.uri));
  const out = [...existing];
  const chunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  for (const ch of chunks) {
    const uri = ch.web?.uri;
    if (uri && uri.startsWith('https://') && !seen.has(uri)) {
      seen.add(uri);
      out.push({
        title: (ch.web?.title || uri).slice(0, 90),
        uri,
      });
      if (out.length >= 6) break;
    }
  }
  return out;
}

export async function runTravelAgent(
  rawBody: unknown,
  geminiApiKey?: string
): Promise<{
  status: number;
  body:
    | {
        reply: string;
        updatedTrip?: TripResult;
        sources: GroundSource[];
      }
    | { error: string };
}> {
  if (!geminiApiKey) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to chat with Humsafar AI.',
      },
    };
  }

  try {
    if (!rawBody || typeof rawBody !== 'object') {
      throw new Error('Invalid agent request payload.');
    }

    const {
      message,
      history = [],
      currentTrip = null,
    } = rawBody as {
      message?: unknown;
      history?: Array<{ role?: string; content?: string }>;
      currentTrip?: TripParams | null;
    };

    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 1200
    ) {
      throw new Error(
        'Enter a question or trip request between 1 and 1,200 characters.'
      );
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const activeContext = currentTrip
      ? `Active Trip Config: ${JSON.stringify(currentTrip)}`
      : 'Active Trip Config: None yet (default baseline if building a new trip: origin Mumbai, start 7 days from today, 4 days, 2 travelers, INR 25000).';

    const systemInstruction =
      `You are Humsafar AI, a seasoned, thoughtful Indian travel advisor and trip planning agent (today is ${todayIso}). ` +
      `Respond with genuine understanding like an experienced human travel specialist — never like a robotic command bot.\n` +
      `- If the user asks a travel question (e.g., packing advice, best season, permits like Inner Line Permit for Arunachal/Sikkim/Ladakh, local street food, safety, train vs flight comparisons, destination comparisons, budget feasibility, or cultural tips), answer directly and thoughtfully in their language (English, Hindi, or Hinglish), using Google Search when real-time facts, routes, or current prices help. Do NOT modify their trip unless they ask to plan or change it.\n` +
      `- If the user asks to create a new trip or modify their active trip (e.g., "plan a 5-day trip to Meghalaya", "add 2 days", "make it cheaper", "switch to train", "hum 4 dost hain Rishikesh jaana hai"), call \`plan_or_modify_trip\` with the requested changes while preserving unmentioned fields from Active Trip Config, and then explain the updated itinerary and cost reasoning clearly.\n` +
      `- If live weather is relevant or requested, call \`get_destination_weather\`.\n` +
      `- Keep answers crisp, structured with clear bullet points when helpful, grounded in real Indian geography and prices, and honest about assumptions (never pretend to book tickets).\n` +
      `${activeContext}`;

    const cleanHistory: Content[] = (Array.isArray(history) ? history : [])
      .slice(-8)
      .filter(
        (m): m is { role: 'user' | 'assistant'; content: string } =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content.slice(0, 1200) }],
      }));

    const contents: Content[] = [
      ...cleanHistory,
      { role: 'user', parts: [{ text: message.trim() }] },
    ];

    const toolsWithSearch = [
      { googleSearch: {} },
      { functionDeclarations: [planOrModifyTripDecl, getDestinationWeatherDecl] },
    ];
    const toolsOnlyFn = [
      { functionDeclarations: [planOrModifyTripDecl, getDestinationWeatherDecl] },
    ];

    async function callAgentModel(
      turnContents: Content[],
      allowSearch: boolean
    ): Promise<Awaited<ReturnType<typeof ai.models.generateContent>>> {
      try {
        return await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: turnContents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: allowSearch ? toolsWithSearch : toolsOnlyFn,
            ...(allowSearch
              ? { toolConfig: { includeServerSideToolInvocations: true } }
              : {}),
          },
        });
      } catch (err: unknown) {
        const errMsg = String((err as { message?: string })?.message || err || '');
        if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(errMsg)) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 350));
        try {
          return await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: turnContents,
            config: {
              systemInstruction,
              tools: allowSearch ? toolsWithSearch : toolsOnlyFn,
              ...(allowSearch
                ? { toolConfig: { includeServerSideToolInvocations: true } }
                : {}),
            },
          });
        } catch {
          return await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: turnContents,
            config: {
              systemInstruction,
              tools: toolsOnlyFn,
            },
          });
        }
      }
    }

    let updatedTrip: TripResult | undefined;
    let sources: GroundSource[] = [];

    let response = await callAgentModel(contents, true);

    sources = collectSources(response, sources);

    // Handle up to 2 tool-calling turns cleanly
    for (let step = 0; step < 2; step++) {
      const fnCalls = response.functionCalls;
      const previousContent = response.candidates?.[0]?.content;
      if (!fnCalls?.length || !previousContent) break;

      const functionResponses: Array<{
        functionResponse: {
          id?: string;
          name: string;
          response: Record<string, unknown>;
        };
      }> = [];

      for (const call of fnCalls) {
        if (call.name === 'plan_or_modify_trip') {
          try {
            const args = (call.args || {}) as Record<string, unknown>;
            const base: TripParams = currentTrip
              ? structuredClone(currentTrip)
              : defaultSeedParams();

            const next: TripParams = {
              ...base,
              ...(typeof args.origin === 'string' && args.origin.trim()
                ? { origin: args.origin.trim() }
                : {}),
              ...(typeof args.dest === 'string' && args.dest.trim()
                ? { dest: args.dest.trim() }
                : {}),
              ...(typeof args.start === 'string' && args.start.trim()
                ? { start: args.start.trim() }
                : {}),
              ...(Number.isInteger(Number(args.days)) && Number(args.days) > 0
                ? { days: Math.min(30, Math.max(1, Number(args.days))) }
                : {}),
              ...(Number.isInteger(Number(args.travelers)) &&
              Number(args.travelers) > 0
                ? {
                    travelers: Math.min(25, Math.max(1, Number(args.travelers))),
                  }
                : {}),
              ...(Number.isFinite(Number(args.budget)) &&
              Number(args.budget) > 0
                ? { budget: Number(args.budget) }
                : {}),
              ...(args.currency === 'INR' ||
              args.currency === 'USD' ||
              args.currency === 'EUR'
                ? { currency: args.currency }
                : {}),
              ...(typeof args.transport === 'string' &&
              ['Train', 'Bus', 'Car', 'Flight', 'No preference'].includes(
                args.transport
              )
                ? { transport: args.transport as TransportMode }
                : {}),
              ...(typeof args.stay === 'string' &&
              [
                'Hostel',
                'Budget Hotel',
                'Standard Hotel',
                'Premium Hotel',
                'Resort',
              ].includes(args.stay)
                ? { stay: args.stay as StayType }
                : {}),
              ...(typeof args.pace === 'string' &&
              ['Relaxed', 'Balanced', 'Packed'].includes(args.pace)
                ? { pace: args.pace as TravelPace }
                : {}),
              ...(Array.isArray(args.interests)
                ? {
                    interests: args.interests.filter(
                      (x): x is string => typeof x === 'string'
                    ),
                  }
                : {}),
              ...(typeof args.economy === 'boolean'
                ? { economy: args.economy }
                : {}),
              ...(typeof args.notes === 'string'
                ? { notes: args.notes.slice(0, 500) }
                : {}),
            };

            updatedTrip = await generateTripResult(next, {
              geminiApiKey,
              livePricing: true,
              liveImages: true,
              interpreter: 'Humsafar AI Agent',
            });

            if (updatedTrip.pricingMeta?.sources.length) {
              sources = [
                ...sources,
                ...updatedTrip.pricingMeta.sources.filter(
                  (s) => !sources.some((x) => x.uri === s.uri)
                ),
              ].slice(0, 6);
            }

            functionResponses.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: {
                  ok: true,
                  route: `${updatedTrip.p.origin} to ${updatedTrip.p.dest} (${updatedTrip.stateName})`,
                  days: updatedTrip.p.days,
                  travelers: updatedTrip.p.travelers,
                  transportSelected: updatedTrip.t.pick,
                  staySelected: updatedTrip.h.pick,
                  totalEstimatedInr: updatedTrip.b.total,
                  budgetBreakdownInr: updatedTrip.b.parts,
                  pricingMode: updatedTrip.pricingMeta?.mode,
                  marketNote: updatedTrip.pricingMeta?.note,
                  dayHighlights: updatedTrip.d.map((d) => ({
                    day: d.day,
                    stops: d.visits.map((v) => v.name),
                  })),
                },
              },
            });
          } catch (toolErr: unknown) {
            functionResponses.push({
              functionResponse: {
                id: call.id,
                name: call.name || 'plan_or_modify_trip',
                response: {
                  ok: false,
                  error:
                    toolErr instanceof Error
                      ? toolErr.message
                      : 'Unable to build trip with those inputs.',
                },
              },
            });
          }
        } else if (call.name === 'get_destination_weather') {
          try {
            const place = String(
              (call.args as { place?: unknown })?.place || 'Goa'
            );
            const { INDIAN_STATES_CATALOG } = await import(
              '../data/indianStates.ts'
            );
            const cleanPlace = place.trim().toLowerCase();
            const stateMatch = INDIAN_STATES_CATALOG.find(
              (s) =>
                s.state.toLowerCase() === cleanPlace ||
                s.city.toLowerCase() === cleanPlace ||
                s.aliases?.some((a) => a.toLowerCase() === cleanPlace)
            );
            const coords = stateMatch
              ? stateMatch.center
              : (await resolveCity(place)).center;
            const weather = await fetchWeatherForCoords(coords[0], coords[1]);
            functionResponses.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: {
                  ok: true,
                  place,
                  temperatureC: weather.temperatureC,
                  windKmh: weather.windKmh,
                },
              },
            });
          } catch (wErr: unknown) {
            functionResponses.push({
              functionResponse: {
                id: call.id,
                name: call.name || 'get_destination_weather',
                response: {
                  ok: false,
                  error:
                    wErr instanceof Error
                      ? wErr.message
                      : 'Weather unavailable.',
                },
              },
            });
          }
        }
      }

      contents.push(previousContent);
      contents.push({ role: 'user', parts: functionResponses });

      response = await callAgentModel(contents, false);
      sources = collectSources(response, sources);
    }

    const replyText =
      (response.text || '').trim() ||
      (updatedTrip
        ? `Updated your ${updatedTrip.p.days}-day trip from ${updatedTrip.p.origin} to ${updatedTrip.p.dest} with live estimates.`
        : 'I reviewed your request. Could you share a bit more detail about what you have in mind?');

    return {
      status: 200,
      body: {
        reply: replyText,
        updatedTrip,
        sources,
      },
    };
  } catch (err: unknown) {
    return mapPlannerError(err);
  }
}

export type { AgentChatMessage };
