import { useMemo, useState } from 'react';
import {
  Bookmark,
  CloudSun,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageCircle,
  Pencil,
  TrendingDown,
  X,
} from 'lucide-react';
import { formatTripMoney } from '../data/catalog';
import { ATTRACTION_PHOTOS, getDestinationImage } from '../data/photos';
import {
  describeTripDelta,
  exportItineraryWithImages,
  formatTripDate,
  requestTripPlan,
  requestWeather,
} from '../lib/api';
import type {
  ChangeHistoryItem,
  PhotoEntry,
  TripParams,
  TripResult,
  WeatherInfo,
} from '../types/trip';
import { ItineraryMapTab } from './ItineraryMapTab';

interface MyTripViewProps {
  trip: TripResult | null;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onTripUpdated?: (nextTrip: TripResult, historyItem?: ChangeHistoryItem) => void;
  onOpenPlanner: (params?: TripParams) => void;
  onOpenAi: () => void;
}

type TripSubTab = 'Itinerary' | 'Map' | 'Budget' | 'Comparisons';

export function MyTripView({
  trip,
  isSaved = false,
  onToggleSave,
  onTripUpdated,
  onOpenPlanner,
  onOpenAi,
}: MyTripViewProps) {
  const [subTab, setSubTab] = useState<TripSubTab>('Itinerary');
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [cheaperLoading, setCheaperLoading] = useState(false);
  const [cheaperNotice, setCheaperNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
    canTrimDay?: boolean;
  } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);

  const galleryPhotos = useMemo<PhotoEntry[]>(() => {
    if (!trip) return [];
    if (trip.gallery && trip.gallery.length > 0) {
      return trip.gallery;
    }
    const seen = new Map<string, PhotoEntry>();
    for (const day of trip.d) {
      for (const v of day.visits) {
        if (v.photoUrl && !seen.has(v.photoUrl)) {
          seen.set(v.photoUrl, {
            src: v.photoUrl,
            caption: v.name,
            location: `${trip.p.dest}, ${trip.stateName || 'India'}`,
          });
        } else {
          const entry = ATTRACTION_PHOTOS[v.name];
          if (entry && !seen.has(entry.src)) {
            seen.set(entry.src, entry);
          }
        }
      }
    }
    const list = Array.from(seen.values());
    if (list.length === 0) {
      list.push({
        src: trip.heroImage || getDestinationImage(trip.p.dest),
        caption: trip.p.dest,
        location: trip.stateName || 'India',
      });
    }
    return list;
  }, [trip]);

  if (!trip) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="h-56 w-full bg-slate-100 relative">
          <img
            src="/assets/aistudio/hero_ba63b1b7.jpg"
            alt="Kerala backwaters houseboat"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/60 to-transparent"
          />
        </div>
        <div className="p-6 sm:p-8 space-y-4">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Trip
          </h1>
          <p className="text-sm text-slate-600 max-w-xl leading-relaxed">
            Choose any Indian state or city, traveler count, and target budget
            to build a live-priced itinerary with real-time photography and
            interactive route mapping.
          </p>
          <button
            type="button"
            onClick={() => onOpenPlanner()}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Create my itinerary
          </button>
        </div>
      </section>
    );
  }

  const fmt = (v: number) => formatTripMoney(v, trip.p.currency, trip.rate);
  const budgetRatioPct = Math.round(
    ((trip.b.total * trip.rate) / trip.p.budget) * 100
  );
  const budgetDiffInr = Math.abs(trip.p.budget / trip.rate - trip.b.total);
  const isOverBudget = trip.b.total * trip.rate > trip.p.budget;
  const heroSrc = trip.heroImage || getDestinationImage(trip.p.dest);

  const handleCheckWeather = async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const w = await requestWeather(trip.center[0], trip.center[1]);
      setWeather(w);
    } catch (err: unknown) {
      setWeatherError(
        err instanceof Error ? err.message : 'Weather lookup failed.'
      );
    } finally {
      setWeatherLoading(false);
    }
  };

  const applyCheaperPlan = async (trimDay = false) => {
    if (!onTripUpdated) return;
    setCheaperLoading(true);
    setCheaperNotice(null);
    try {
      const sortedTransport = [...trip.t.offers].sort((a, b) => a.cost - b.cost);
      const cheapestTransport = sortedTransport[0]?.mode || trip.p.transport;

      const sortedStays = [...trip.h.offers].sort((a, b) => a.cost - b.cost);
      const cheaperStays = sortedStays.filter(
        (s) => s.cost < trip.h.pick.cost
      );
      let nextStay = trip.p.stay;
      if (cheaperStays.length > 0) {
        const budgetTier = cheaperStays.find((s) => s.type === 'Budget Hotel');
        if (
          budgetTier &&
          ['Standard Hotel', 'Premium Hotel', 'Resort'].includes(trip.p.stay)
        ) {
          nextStay = budgetTier.type;
        } else {
          nextStay = sortedStays[0].type;
        }
      }

      const nextParams: TripParams = {
        ...trip.p,
        transport: cheapestTransport,
        stay: nextStay,
        economy: true,
        days: trimDay ? Math.max(1, trip.p.days - 1) : trip.p.days,
      };

      const nextTrip = await requestTripPlan(nextParams, undefined, {
        livePricing: true,
        liveImages: true,
      });

      const savedAmount = trip.b.total - nextTrip.b.total;
      if (savedAmount > 0) {
        const reason = describeTripDelta(trip, nextTrip);
        onTripUpdated(nextTrip, {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          msg: trimDay ? 'Make it cheaper (trimmed 1 day)' : 'Make it cheaper',
          oldTotal: trip.b.total,
          newTotal: nextTrip.b.total,
          reason,
          interpreter: 'Cost optimizer',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        setCheaperNotice({
          tone: 'success',
          text: `Saved ${fmt(savedAmount)} — new estimate ${formatTripMoney(
            nextTrip.b.total,
            nextTrip.p.currency,
            nextTrip.rate
          )} (${nextTrip.t.pick.mode}, ${nextTrip.h.pick.type}, economy allowances).`,
        });
      } else {
        setCheaperNotice({
          tone: 'info',
          text:
            trip.p.days > 1
              ? `Already using the lowest-cost transport (${trip.t.pick.mode}), stay (${trip.h.pick.type}), and economy daily allowances.`
              : `Already using the lowest-cost configuration (${trip.t.pick.mode} & ${trip.h.pick.type}) for a 1-day trip.`,
          canTrimDay: trip.p.days > 1,
        });
      }
    } catch (err: unknown) {
      setCheaperNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to optimize trip cost right now.',
      });
    } finally {
      setCheaperLoading(false);
    }
  };

  const handleDownloadVisual = async () => {
    setDownloading(true);
    try {
      await exportItineraryWithImages(trip, fmt, {
        heroSrc,
        attractionPhotos: ATTRACTION_PHOTOS,
        galleryPhotos,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700">
              Active Itinerary
              {trip.stateName && trip.stateName !== trip.p.dest
                ? ` · ${trip.stateName}`
                : ''}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {trip.p.origin} to {trip.p.dest}
            </h1>
            <p className="text-sm text-slate-600 tabular-nums">
              {formatTripDate(trip.p.start, 0)} –{' '}
              {formatTripDate(trip.p.start, trip.p.days - 1)} · {trip.p.days}{' '}
              days · {trip.p.travelers}{' '}
              {trip.p.travelers === 1 ? 'traveler' : 'travelers'} ·{' '}
              {trip.p.pace} pace
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenPlanner(trip.p)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Pencil className="h-4 w-4" />
              <span>Edit details</span>
            </button>

            {onTripUpdated && (
              <button
                type="button"
                disabled={cheaperLoading}
                onClick={() => void applyCheaperPlan(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
              >
                <TrendingDown className="h-4 w-4" />
                <span>{cheaperLoading ? 'Optimizing...' : 'Make it cheaper'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAi}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 text-slate-600" />
              <span>Ask Humsafar AI</span>
            </button>

            {onToggleSave && (
              <button
                type="button"
                aria-pressed={isSaved}
                onClick={onToggleSave}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                  isSaved
                    ? 'border-blue-700 bg-blue-50 text-blue-800 hover:bg-blue-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`h-4 w-4 ${isSaved ? 'fill-current text-blue-700' : ''}`}
                />
                <span>{isSaved ? 'Saved' : 'Save trip'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadVisual()}
              title="Download visual itinerary with photos and text"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? 'Preparing...' : 'Download'}</span>
            </button>

            <button
              type="button"
              disabled={weatherLoading}
              onClick={() => void handleCheckWeather()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <CloudSun className="h-4 w-4" />
              <span>{weatherLoading ? 'Loading...' : 'Check weather'}</span>
            </button>
          </div>
        </div>

        {cheaperNotice && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
              cheaperNotice.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : cheaperNotice.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <span>{cheaperNotice.text}</span>
            {cheaperNotice.canTrimDay && (
              <button
                type="button"
                disabled={cheaperLoading}
                onClick={() => void applyCheaperPlan(true)}
                className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                Trim 1 day to save more
              </button>
            )}
          </div>
        )}

        {(weather || weatherError) && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-2.5 text-sm ${
              weatherError
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {weatherError ||
              (weather
                ? `Current conditions in ${trip.p.dest}: ${weather.temperatureC} °C · Wind ${weather.windKmh} km/h (Open-Meteo)`
                : null)}
          </div>
        )}

        {/* 4-Column KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-5">
          <div>
            <span className="block text-xs text-slate-500">
              Estimated total
            </span>
            <span className="mt-1 block text-xl font-bold text-slate-900 font-mono tabular-nums">
              {fmt(trip.b.total)}
            </span>
          </div>

          <div>
            <span className="block text-xs text-slate-500">Target budget</span>
            <span className="mt-1 block text-xl font-bold text-slate-900 font-mono tabular-nums">
              {fmt(trip.p.budget / trip.rate)}
            </span>
          </div>

          <div>
            <span className="block text-xs text-slate-500">Transport</span>
            <span className="mt-1 block text-xl font-bold text-slate-900">
              {trip.t.pick.mode}
            </span>
          </div>

          <div>
            <span className="block text-xs text-slate-500">Accommodation</span>
            <span className="mt-1 block text-xl font-bold text-slate-900">
              {trip.h.pick.type}
            </span>
          </div>
        </div>
      </section>

      {/* Photo Strip Gallery */}
      <button
        type="button"
        onClick={() => setGalleryIndex(0)}
        className="group relative flex h-44 w-full gap-1.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <img
          src={heroSrc}
          alt={trip.p.dest}
          onError={(e) => {
            if (e.currentTarget.dataset.fbApplied) return;
            e.currentTarget.dataset.fbApplied = '1';
            e.currentTarget.src = getDestinationImage(trip.p.dest);
          }}
          className="h-full w-1/2 object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        {galleryPhotos.slice(0, 2).map((photo) => (
          <img
            key={photo.src}
            src={photo.src}
            alt={photo.caption}
            onError={(e) => {
              if (e.currentTarget.dataset.fbApplied) return;
              e.currentTarget.dataset.fbApplied = '1';
              e.currentTarget.src = getDestinationImage(trip.p.dest);
            }}
            className="h-full w-1/4 object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ))}
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 px-3 py-1.5 text-xs font-medium text-white">
          <ImageIcon className="h-3.5 w-3.5" />
          <span>View destination photos ({galleryPhotos.length})</span>
        </span>
      </button>

      {/* Segmented View Switcher */}
      <div
        className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1"
        role="tablist"
        aria-label="Trip sections"
      >
        {(['Itinerary', 'Map', 'Budget', 'Comparisons'] as TripSubTab[]).map(
          (t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={subTab === t}
              onClick={() => setSubTab(t)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                subTab === t
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          )
        )}
      </div>

      {/* Tab Content */}
      {subTab === 'Itinerary' && (
        <div className="space-y-4">
          {trip.d.map((day, i) => {
            const daySum =
              day.visits.reduce((s, v) => s + v.cost, 0) +
              day.meals +
              day.local +
              120 * trip.p.travelers +
              (i < trip.p.days - 1
                ? trip.h.pick.cost / Math.max(1, trip.p.days - 1)
                : 0) +
              (i === 0 ? trip.t.pick.cost : 0);

            const photoStop = day.visits.find(
              (v) => v.photoUrl || ATTRACTION_PHOTOS[v.name]
            );
            const dayPhotoSrc =
              photoStop?.photoUrl ||
              (photoStop ? ATTRACTION_PHOTOS[photoStop.name]?.src : undefined) ||
              heroSrc;
            const dayPhotoCaption =
              (photoStop
                ? ATTRACTION_PHOTOS[photoStop.name]?.caption || photoStop.name
                : trip.p.dest);

            const lunchSlots = ['12:15', '12:30', '12:45'];
            const dinnerSlots = ['18:30', '19:00', '19:15'];
            const scheduleEntries = [
              ...day.visits.map((v) => ({
                time: v.time,
                text: `${v.name} · ${v.minutes} min · ${v.cost === 0 ? 'Free entry' : fmt(v.cost)}`,
              })),
              { time: lunchSlots[i % lunchSlots.length], text: 'Lunch and transfer break' },
              { time: dinnerSlots[i % dinnerSlots.length], text: 'Local dinner and free time' },
            ].sort((a, b) => a.time.localeCompare(b.time));

            return (
              <article
                key={day.day}
                className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
              >
                <div className="flex flex-col md:flex-row justify-between gap-6">
                  <div className="flex-1 space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-blue-700 tabular-nums">
                          Day {day.day} · {formatTripDate(trip.p.start, i)}
                        </p>
                        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                          {day.visits[0]?.name || 'Free exploration'}
                        </h2>
                      </div>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Est. day spend:{' '}
                        <strong className="font-mono text-slate-900">
                          {fmt(daySum)}
                        </strong>
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {scheduleEntries.map((entry, idx) => (
                        <div
                          key={`${entry.time}-${idx}`}
                          className="flex items-baseline gap-4 py-2.5 text-sm"
                        >
                          <span className="w-12 shrink-0 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                            {entry.time}
                          </span>
                          <span className="text-slate-700">{entry.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const idx = galleryPhotos.findIndex(
                        (x) => x.src === dayPhotoSrc
                      );
                      setGalleryIndex(idx >= 0 ? idx : 0);
                    }}
                    className="group relative w-full md:w-56 h-40 shrink-0 overflow-hidden rounded-lg bg-slate-100 text-left"
                  >
                    <img
                      src={dayPhotoSrc}
                      alt={dayPhotoCaption}
                      onError={(e) => {
                        if (e.currentTarget.dataset.fbApplied) return;
                        e.currentTarget.dataset.fbApplied = '1';
                        e.currentTarget.src = getDestinationImage(trip.p.dest);
                      }}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 to-transparent p-2.5 text-xs font-medium text-white">
                      {dayPhotoCaption}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {subTab === 'Map' && <ItineraryMapTab trip={trip} />}

      {subTab === 'Budget' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Budget breakdown
              </h2>
              <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
                {fmt(trip.b.total / trip.p.travelers)} per traveler ·{' '}
                {fmt(trip.b.total / trip.p.days)} daily average
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div
                className={`text-sm font-semibold tabular-nums ${
                  isOverBudget ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {budgetRatioPct}% of budget used · {fmt(budgetDiffInr)}{' '}
                {isOverBudget ? 'over budget' : 'remaining'}
              </div>
              {onTripUpdated && (
                <button
                  type="button"
                  disabled={cheaperLoading}
                  onClick={() => void applyCheaperPlan(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  <span>{cheaperLoading ? 'Optimizing...' : 'Make it cheaper'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {Object.entries(trip.b.parts).map(([category, amount]) => {
              const pct =
                trip.b.total > 0
                  ? Math.round((amount / trip.b.total) * 100)
                  : 0;
              return (
                <div key={category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">
                      {category}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {fmt(amount)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-700"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {trip.pricingMeta && (
            <div className="border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-600">
              <p className="font-medium text-slate-800">
                {trip.pricingMeta.note}
              </p>
              {trip.pricingMeta.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {trip.pricingMeta.sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      <span className="truncate max-w-[200px]">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {subTab === 'Comparisons' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Transport estimates
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Est. duration</th>
                    <th className="py-2.5 pl-4 text-right">Round trip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trip.t.offers.map((offer) => {
                    const selected = trip.t.pick.mode === offer.mode;
                    return (
                      <tr
                        key={offer.mode}
                        className={selected ? 'bg-blue-50/70' : ''}
                      >
                        <td className="py-3 pr-4">
                          <span className="font-semibold text-slate-900">
                            {offer.mode}
                          </span>
                          {selected && (
                            <span className="ml-2 text-xs font-medium text-blue-700">
                              Selected
                            </span>
                          )}
                          {offer.sourceNote && (
                            <span className="block text-xs text-slate-500">
                              {offer.sourceNote}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                          ~{offer.hours} hrs each way
                        </td>
                        <td className="py-3 pl-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {fmt(offer.cost)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Accommodation estimates
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Tier</th>
                    <th className="py-2.5 px-4 text-right">Nightly rate</th>
                    <th className="py-2.5 pl-4 text-right">Total stay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trip.h.offers.map((offer) => {
                    const selected = trip.h.pick.type === offer.type;
                    return (
                      <tr
                        key={offer.type}
                        className={selected ? 'bg-blue-50/70' : ''}
                      >
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          {offer.type}
                          {selected && (
                            <span className="ml-2 text-xs font-medium text-blue-700">
                              Selected
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600 font-mono tabular-nums">
                          {fmt(offer.rate)} /{' '}
                          {offer.type === 'Hostel' ? 'bed' : 'room'}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {fmt(offer.cost)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Planning Checks & Assumptions */}
      <details className="rounded-xl border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          Planning checks and assumptions
        </summary>
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
          {trip.warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
        </div>
      </details>

      {/* Photo Lightbox Modal */}
      {galleryIndex !== null && galleryPhotos[galleryIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Location photos"
        >
          <div className="relative w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setGalleryIndex(null)}
              aria-label="Close gallery"
              className="absolute right-4 top-4 rounded-lg bg-white/90 p-2 text-slate-700 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>

            <img
              src={galleryPhotos[galleryIndex].src}
              alt={galleryPhotos[galleryIndex].caption}
              onError={(e) => {
                if (e.currentTarget.dataset.fbApplied) return;
                e.currentTarget.dataset.fbApplied = '1';
                e.currentTarget.src = getDestinationImage(trip.p.dest);
              }}
              className="h-80 sm:h-96 w-full rounded-xl object-cover"
            />

            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {galleryPhotos[galleryIndex].caption}
                </h3>
                <p className="text-xs text-slate-500">
                  {galleryPhotos[galleryIndex].location}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setGalleryIndex(
                      (galleryIndex - 1 + galleryPhotos.length) %
                        galleryPhotos.length
                    )
                  }
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Previous
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  {galleryIndex + 1} / {galleryPhotos.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setGalleryIndex((galleryIndex + 1) % galleryPhotos.length)
                  }
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
