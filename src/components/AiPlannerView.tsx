import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  Send,
  TrendingDown,
} from 'lucide-react';
import { formatTripMoney } from '../data/catalog';
import { describeTripDelta, requestAgentReply } from '../lib/api';
import type {
  AgentChatMessage,
  ChangeHistoryItem,
  TripParams,
  TripResult,
} from '../types/trip';

interface AiPlannerViewProps {
  trip: TripResult | null;
  history: ChangeHistoryItem[];
  messages: AgentChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<AgentChatMessage[]>>;
  onTripUpdated: (nextTrip: TripResult, historyItem?: ChangeHistoryItem) => void;
  onOpenPlanner: (params?: TripParams) => void;
  onOpenMyTrip: () => void;
}

const STARTER_PROMPTS = [
  'What should I pack for Sikkim in December and do I need permits?',
  'Compare Meghalaya vs Kerala for a relaxed 5-day nature trip',
  'What local street food should I try in Jaipur or Varanasi?',
  'Plan a 5-day trip from Mumbai to Leh under ₹45,000',
  'Make my current trip cheaper',
];

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const clean = trimmed.replace(/\*\*(.*?)\*\*/g, '$1');
        if (clean.startsWith('- ') || clean.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-blue-600 shrink-0" />
              <span>{clean.slice(2)}</span>
            </div>
          );
        }
        return <p key={idx}>{clean}</p>;
      })}
    </div>
  );
}

export function AiPlannerView({
  trip,
  history,
  messages,
  onMessagesChange,
  onTripUpdated,
  onOpenPlanner,
  onOpenMyTrip,
}: AiPlannerViewProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const sendMessage = async (rawMsg: string) => {
    const trimmed = rawMsg.trim();
    if (!trimmed || loading) return;

    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: AgentChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: nowTime,
    };

    const nextThread = [...messages, userMsg];
    onMessagesChange(nextThread);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await requestAgentReply({
        message: trimmed,
        history: messages.map((m) => ({ role: m.role, content: m.content })),
        currentTrip: trip?.p || null,
      });

      let tripChange: AgentChatMessage['tripChange'];
      if (res.updatedTrip) {
        const updated = res.updatedTrip;
        const reason = trip
          ? describeTripDelta(trip, updated)
          : `Planned ${updated.p.days}-day itinerary from ${updated.p.origin} to ${updated.p.dest}`;

        tripChange = {
          origin: updated.p.origin,
          dest: updated.p.dest,
          days: updated.p.days,
          oldTotal: trip?.b.total,
          newTotal: updated.b.total,
          currency: updated.p.currency,
          rate: updated.rate,
          summary: reason,
        };

        const historyItem: ChangeHistoryItem | undefined = trip
          ? {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              msg: trimmed,
              oldTotal: trip.b.total,
              newTotal: updated.b.total,
              reason,
              interpreter: updated.interpreter || 'Humsafar AI Agent',
              timestamp: nowTime,
            }
          : undefined;

        onTripUpdated(updated, historyItem);
      }

      const assistantMsg: AgentChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        sources: res.sources,
        tripChange,
      };

      onMessagesChange((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach Humsafar AI.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-blue-700">
            Conversational Indian Travel Agent
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Ask Humsafar AI
          </h1>
          <p className="text-sm text-slate-600">
            Ask any travel question (routes, permits, packing, street food,
            weather, budgets) or ask me to plan and customize trips across
            India.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => onMessagesChange([])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New chat</span>
            </button>
          )}
          {trip && (
            <button
              type="button"
              onClick={onOpenMyTrip}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <span>Open itinerary</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-6 items-start">
        {/* Conversational Agent Thread */}
        <section className="rounded-xl border border-slate-200 bg-white flex flex-col min-h-[520px] max-h-[72dvh]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="py-6 space-y-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <MessageCircle className="h-4 w-4" />
                  </span>
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-slate-900">
                      Namaste! I’m Humsafar AI, your Indian travel specialist.
                    </p>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                      Ask me anything in English, Hindi, or Hinglish — whether
                      you want advice on Inner Line Permits for Ladakh &amp; the
                      Northeast, live seasonal costs, train vs flight tradeoffs,
                      or want me to build or update an itinerary.
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-slate-500">
                    Try asking:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendMessage(prompt)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 text-left hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                      msg.role === 'user'
                        ? 'bg-blue-700 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-800'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      renderFormattedText(msg.content)
                    )}

                    {msg.tripChange && (
                      <div className="mt-3 rounded-xl border border-blue-200 bg-white p-3 text-xs text-slate-700 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-bold text-slate-900">
                            Itinerary updated: {msg.tripChange.origin} →{' '}
                            {msg.tripChange.dest} ({msg.tripChange.days} days)
                          </span>
                          <span className="font-mono font-semibold text-blue-700 tabular-nums">
                            {formatTripMoney(
                              msg.tripChange.newTotal,
                              msg.tripChange.currency,
                              msg.tripChange.rate
                            )}
                          </span>
                        </div>
                        <p className="text-slate-600">{msg.tripChange.summary}</p>
                        <button
                          type="button"
                          onClick={onOpenMyTrip}
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline pt-0.5"
                        >
                          <span>View full itinerary &amp; live map</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2.5 border-t border-slate-200/80 pt-2 flex flex-wrap gap-2.5 text-xs">
                        {msg.sources.map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                          >
                            <span className="truncate max-w-[180px]">
                              {src.title}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-slate-400 tabular-nums">
                    {msg.role === 'user' ? 'You' : 'Humsafar AI'} ·{' '}
                    {msg.timestamp}
                  </span>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-start">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  Thinking &amp; checking Indian travel details...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="border-t border-slate-200 p-4 space-y-2.5"
          >
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {error}
              </div>
            )}

            <div className="flex items-end gap-2.5">
              <textarea
                rows={2}
                required
                maxLength={1200}
                placeholder="Ask a travel question or request an itinerary change..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none resize-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="h-4 w-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </section>

        {/* Active Trip Context Panel */}
        <aside className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {trip ? 'Active trip context' : 'No active trip selected'}
          </h2>
          {trip ? (
            <>
              <dl className="space-y-2.5 text-sm border-t border-slate-100 pt-3">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Route</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {trip.p.origin} → {trip.p.dest}
                    {trip.stateName && trip.stateName !== trip.p.dest
                      ? ` (${trip.stateName})`
                      : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Stay &amp; transit</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {trip.h.pick.type} · {trip.t.pick.mode}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Estimated total / budget</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums text-right">
                    {formatTripMoney(
                      trip.b.total,
                      trip.p.currency,
                      trip.rate
                    )}{' '}
                    /{' '}
                    {formatTripMoney(
                      trip.p.budget / trip.rate,
                      trip.p.currency,
                      trip.rate
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Interests</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {trip.p.interests.join(', ') || 'General'}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage('Make my current trip cheaper')}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  <span>Make it cheaper</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPlanner(trip.p)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Edit structured form
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPlanner()}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Plan another state
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              <p className="text-sm text-slate-600 leading-relaxed">
                Ask Humsafar AI to design a trip for any state in India, or open
                the structured trip planner to configure dates and budget.
              </p>
              <button
                type="button"
                onClick={() => onOpenPlanner()}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Open structured planner
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Revision History */}
      {history.length > 0 && trip && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Trip revision history
          </h2>
          <div className="space-y-3">
            {[...history].reverse().map((item) => {
              const delta = item.newTotal - item.oldTotal;
              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      “{item.msg}”
                    </p>
                    <p className="text-sm text-slate-600">{item.reason}</p>
                    <p className="text-xs text-slate-400">
                      {item.interpreter} · {item.timestamp}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0 font-mono text-xs tabular-nums space-y-0.5">
                    <p className="text-slate-500">
                      {formatTripMoney(
                        item.oldTotal,
                        trip.p.currency,
                        trip.rate
                      )}{' '}
                      →{' '}
                      <strong className="text-slate-900">
                        {formatTripMoney(
                          item.newTotal,
                          trip.p.currency,
                          trip.rate
                        )}
                      </strong>
                    </p>
                    <p
                      className={
                        delta <= 0
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {delta <= 0
                        ? `Saved ${formatTripMoney(
                            Math.abs(delta),
                            trip.p.currency,
                            trip.rate
                          )}`
                        : `Added ${formatTripMoney(
                            delta,
                            trip.p.currency,
                            trip.rate
                          )}`}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
