import { useEffect, useState } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import {
  CURATED_PACKAGES,
  DESTINATIONS_META,
  createFreshTripParams,
  formatTripMoney,
} from '../data/catalog';
import { getDestinationImage } from '../data/photos';
import {
  formatTripDate,
  requestLiveImages,
  requestTripPlan,
} from '../lib/api';
import type { SavedTripRecord, TripParams, TripResult } from '../types/trip';

interface SavedTripsViewProps {
  savedIds: string[];
  savedTrips: SavedTripRecord[];
  onToggleSave: (id: string) => void;
  onRemoveSavedTrip: (id: string) => void;
  onSelectTrip: (result: TripResult) => void;
  onOpenPlanner: (params?: TripParams) => void;
  onExplore: () => void;
}

export function SavedTripsView({
  savedIds,
  savedTrips,
  onToggleSave,
  onRemoveSavedTrip,
  onSelectTrip,
  onOpenPlanner,
  onExplore,
}: SavedTripsViewProps) {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveImages, setLiveImages] = useState<Record<string, string>>({});

  const savedPackages = CURATED_PACKAGES.filter((pkg) =>
    savedIds.includes(`pkg-${pkg.id}`)
  );
  const savedDestinations = Object.keys(DESTINATIONS_META).filter((city) =>
    savedIds.includes(city)
  );

  useEffect(() => {
    const titles = [
      ...savedPackages.map((p) => p.wikiTitle),
      ...savedDestinations.map((c) => DESTINATIONS_META[c].wikiTitle),
    ];
    if (titles.length) {
      requestLiveImages(titles)
        .then(setLiveImages)
        .catch(() => {
          // Fallback to local photos cleanly
        });
    }
  }, [savedIds.length]);

  const handleOpenSaved = async (key: string, params: TripParams) => {
    setOpeningId(key);
    setError(null);
    try {
      const result = await requestTripPlan(params, undefined, {
        livePricing: true,
        liveImages: true,
      });
      onSelectTrip(result);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to open saved trip.'
      );
    } finally {
      setOpeningId(null);
    }
  };

  const totalSaved =
    savedTrips.length + savedPackages.length + savedDestinations.length;

  if (totalSaved === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <Bookmark className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Saved Trips
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Save any active trip in My Trip or bookmark states and packages from
          Explore to compare routes and reopen them anytime.
        </p>
        <button
          type="button"
          onClick={onExplore}
          className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Browse all-India trips
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-blue-700">Bookmarks</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Saved Trips ({totalSaved})
        </h1>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {savedTrips.map((record) => {
          const t = record.trip;
          const fallbackImg = getDestinationImage(t.p.dest);
          const img = t.heroImage || fallbackImg;
          return (
            <article
              key={record.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <img
                  src={img}
                  alt={`${t.p.origin} to ${t.p.dest}`}
                  onError={(e) => {
                    if (e.currentTarget.dataset.fbApplied) return;
                    e.currentTarget.dataset.fbApplied = '1';
                    e.currentTarget.src = fallbackImg;
                  }}
                  className="h-44 w-full object-cover"
                />
                <div className="p-5 space-y-2">
                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatTripDate(t.p.start, 0)} · {t.p.days} days ·{' '}
                    {t.p.travelers}{' '}
                    {t.p.travelers === 1 ? 'traveler' : 'travelers'}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">
                    {t.p.origin} → {t.p.dest}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {t.h.pick.type} · {t.t.pick.mode} ·{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {formatTripMoney(t.b.total, t.p.currency, t.rate)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTrip(t)}
                    className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    Open itinerary
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPlanner(t.p)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Customize
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveSavedTrip(record.id)}
                  aria-label={`Remove ${t.p.origin} to ${t.p.dest} from saved trips`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}
        {savedPackages.map((pkg) => {
          const key = `pkg-${pkg.id}`;
          const params: TripParams = {
            ...createFreshTripParams(),
            dest: pkg.dest,
            days: pkg.days,
            stay: pkg.stay,
            transport: pkg.transport,
            interests: pkg.interests,
            pace: pkg.theme === 'Slow travel' ? 'Relaxed' : 'Balanced',
          };
          const rawImg = liveImages[pkg.wikiTitle];
          const img = rawImg
            ? rawImg.startsWith('/api/photo?') && !rawImg.includes('&fb=')
              ? `${rawImg}&fb=${encodeURIComponent(pkg.image)}`
              : rawImg
            : pkg.image;

          return (
            <article
              key={key}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <img
                  src={img}
                  alt={pkg.title}
                  onError={(e) => {
                    if (e.currentTarget.dataset.fbApplied) return;
                    e.currentTarget.dataset.fbApplied = '1';
                    e.currentTarget.src = pkg.image;
                  }}
                  className="h-44 w-full object-cover"
                />
                <div className="p-5 space-y-2">
                  <p className="text-xs text-slate-500">
                    {pkg.stateName} · {pkg.theme} · {pkg.days} days
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">
                    {pkg.title}
                  </h2>
                  <p className="text-sm text-slate-600">{pkg.summary}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={openingId === key}
                    onClick={() => void handleOpenSaved(key, params)}
                    className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {openingId === key ? 'Opening...' : 'Open itinerary'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPlanner(params)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Customize
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleSave(key)}
                  aria-label={`Remove ${pkg.title} from saved trips`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}

        {savedDestinations.map((city) => {
          const meta = DESTINATIONS_META[city];
          const params: TripParams = {
            ...createFreshTripParams(),
            dest: city,
          };
          const fallbackImg = getDestinationImage(city);
          const rawImg = liveImages[meta.wikiTitle];
          const img = rawImg
            ? rawImg.startsWith('/api/photo?') && !rawImg.includes('&fb=')
              ? `${rawImg}&fb=${encodeURIComponent(fallbackImg)}`
              : rawImg
            : fallbackImg;

          return (
            <article
              key={city}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <img
                  src={img}
                  alt={city}
                  onError={(e) => {
                    if (e.currentTarget.dataset.fbApplied) return;
                    e.currentTarget.dataset.fbApplied = '1';
                    e.currentTarget.src = fallbackImg;
                  }}
                  className="h-44 w-full object-cover"
                />
                <div className="p-5 space-y-2">
                  <p className="text-xs text-slate-500">
                    {meta.state} · {meta.region} · {meta.category}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">{city}</h2>
                  <p className="text-sm text-slate-600">{meta.summary}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => onOpenPlanner(params)}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  Plan {city} trip
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSave(city)}
                  aria-label={`Remove ${city} from saved trips`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
