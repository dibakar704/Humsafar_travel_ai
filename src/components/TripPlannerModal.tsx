import { useState } from 'react';
import { X } from 'lucide-react';
import {
  ALL_INDIA_STATES,
  CURRENCY_OPTIONS,
  DESTINATIONS_META,
  EXTRA_CITIES,
  INTERESTS_LIST,
  PACE_OPTIONS,
  STAY_OPTIONS,
  TRANSPORT_OPTIONS,
  createFreshTripParams,
  formatTripMoney,
} from '../data/catalog';
import { requestTripPlan } from '../lib/api';
import type {
  CurrencyCode,
  StayType,
  TransportMode,
  TravelPace,
  TripParams,
  TripResult,
} from '../types/trip';

interface TripPlannerModalProps {
  initialParams?: TripParams;
  isOpen: boolean;
  onClose: () => void;
  onGenerated: (result: TripResult) => void;
}

export function TripPlannerModal({
  initialParams,
  isOpen,
  onClose,
  onGenerated,
}: TripPlannerModalProps) {
  const [form, setForm] = useState<TripParams>(
    () => initialParams || createFreshTripParams()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<TripResult[] | null>(null);

  if (!isOpen) return null;

  const allDestinations = Array.from(
    new Set([
      ...ALL_INDIA_STATES.map((s) => `${s.city}`),
      ...ALL_INDIA_STATES.map((s) => `${s.state}`),
      ...EXTRA_CITIES,
      'Help me choose',
    ])
  );

  const toggleInterest = (tag: string) => {
    setForm((prev) => ({
      ...prev,
      interests: prev.interests.includes(tag)
        ? prev.interests.filter((x) => x !== tag)
        : [...prev.interests, tag],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (form.dest === 'Help me choose') {
        const topStates = ALL_INDIA_STATES.filter((s) =>
          form.interests.length
            ? form.interests.includes(s.primaryInterest)
            : true
        ).slice(0, 6);
        const pool =
          topStates.length >= 3 ? topStates : ALL_INDIA_STATES.slice(0, 6);

        const candidates = await Promise.all(
          pool.map((item) =>
            requestTripPlan(
              { ...form, dest: item.city },
              undefined,
              { livePricing: false, liveImages: true }
            )
          )
        );
        candidates.sort((a, b) => {
          const score = (r: TripResult) =>
            (r.b.total * r.rate <= form.budget ? 5 : 0) +
            (form.interests.includes(
              DESTINATIONS_META[r.p.dest]?.primaryInterest || ''
            )
              ? 2
              : 0) -
            (r.b.total * r.rate) / form.budget;
          return score(b) - score(a);
        });
        setSuggestions(candidates.slice(0, 3));
      } else {
        const res = await requestTripPlan(form, undefined, {
          livePricing: true,
          liveImages: true,
        });
        onGenerated(res);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate trip plan.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePickSuggestion = async (item: TripResult) => {
    setLoading(true);
    setError(null);
    try {
      const live = await requestTripPlan(item.p, undefined, {
        livePricing: true,
        liveImages: true,
      });
      onGenerated(live);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to finalize live plan.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="planner-modal-title"
    >
      <div className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-blue-700">
              All-India Trip Planner
            </p>
            <h2
              id="planner-modal-title"
              className="mt-1 text-xl font-bold tracking-tight text-slate-900"
            >
              {suggestions ? 'Choose your destination' : 'Plan your journey'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close planner"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {suggestions ? (
          <div className="mt-5 space-y-4">
            {suggestions.map((item) => {
              const meta = DESTINATIONS_META[item.p.dest];
              return (
                <div
                  key={item.p.dest}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {item.p.dest}
                        {meta?.state && meta.state !== item.p.dest
                          ? `, ${meta.state}`
                          : ''}
                      </h3>
                      <span className="text-xs text-slate-500">
                        {meta?.region} · {meta?.primaryInterest}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">{meta?.summary}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Transport{' '}
                      {formatTripMoney(
                        item.t.pick.cost,
                        item.p.currency,
                        item.rate
                      )}{' '}
                      · Stay{' '}
                      {formatTripMoney(
                        item.h.pick.cost,
                        item.p.currency,
                        item.rate
                      )}{' '}
                      · Activities{' '}
                      {formatTripMoney(
                        item.b.parts.Activities,
                        item.p.currency,
                        item.rate
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handlePickSuggestion(item)}
                    className="shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {loading ? 'Opening plan...' : `Choose ${item.p.dest}`}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setSuggestions(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to details
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-sm font-medium text-slate-700">
                Leaving from
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.origin}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, origin: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Destination (Any Indian State or City)
                <input
                  type="text"
                  list="humsafar-cities-list"
                  required
                  maxLength={80}
                  placeholder="e.g. Sikkim, Goa, Leh, Meghalaya, Jaipur"
                  value={form.dest}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, dest: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <datalist id="humsafar-cities-list">
                  {allDestinations.map((city) => (
                    <option key={city} value={city} />
                  ))}
                </datalist>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                First day at destination
                <input
                  type="date"
                  required
                  value={form.start}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, start: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Travel days
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={form.days}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      days: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Travelers
                <input
                  type="number"
                  min={1}
                  max={25}
                  required
                  value={form.travelers}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      travelers: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Total trip budget
                <input
                  type="number"
                  min={1}
                  required
                  value={form.budget}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      budget: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Currency
                <select
                  value={form.currency}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      currency: e.target.value as CurrencyCode,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Travel pace
                <select
                  value={form.pace}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      pace: e.target.value as TravelPace,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {PACE_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Transport preference
                <select
                  value={form.transport}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      transport: e.target.value as TransportMode,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {TRANSPORT_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Accommodation tier
                <select
                  value={form.stay}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      stay: e.target.value as StayType,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {STAY_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700 mb-2">
                Interests
              </span>
              <div className="flex flex-wrap gap-2">
                {INTERESTS_LIST.map((tag) => {
                  const selected = form.interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      aria-pressed={selected}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-sm font-medium text-slate-700">
              Special requirements
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Dietary preferences, senior-friendly pace, early morning departures..."
                value={form.notes || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
              <p className="text-xs text-slate-500">
                Includes route estimates, daily stops, and destination photos.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {loading ? 'Generating trip...' : 'Generate my trip'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
