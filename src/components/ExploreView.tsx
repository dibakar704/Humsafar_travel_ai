import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ALL_INDIA_STATES,
  CURATED_PACKAGES,
  FEATURED_SPOTLIGHTS,
  createFreshTripParams,
  formatTripMoney,
} from '../data/catalog';
import {
  requestExploreQuotes,
  requestLiveImages,
  requestTripPlan,
} from '../lib/api';
import type {
  CuratedPackage,
  IndiaRegion,
  TripParams,
  TripResult,
} from '../types/trip';

function resolvePhotoUrl(
  liveImages: Record<string, string>,
  wikiTitle: string,
  fallbackAsset: string
): string {
  const url = liveImages[wikiTitle];
  if (!url) return fallbackAsset;
  if (url.startsWith('/api/photo?') && !url.includes('&fb=')) {
    return `${url}&fb=${encodeURIComponent(fallbackAsset)}`;
  }
  return url;
}

interface ExploreViewProps {
  savedIds: string[];
  onToggleSave: (id: string) => void;
  onOpenPlanner: (params?: TripParams) => void;
  onSelectTrip: (result: TripResult) => void;
}

type ThemeFilter =
  | 'All trips'
  | 'Coastal'
  | 'Heritage'
  | 'Mountains'
  | 'Slow travel'
  | 'Culture & Wildlife';

type RegionFilter = 'All India' | IndiaRegion;
type SortOption = 'Featured' | 'Lowest price' | 'Shortest trip';

export function ExploreView({
  savedIds,
  onToggleSave,
  onOpenPlanner,
  onSelectTrip,
}: ExploreViewProps) {
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [searchOrigin, setSearchOrigin] = useState('Mumbai');
  const [searchDest, setSearchDest] = useState('Anywhere');
  const [searchStart, setSearchStart] = useState(
    () => createFreshTripParams().start
  );
  const [searchTravelers, setSearchTravelers] = useState(2);

  const [regionFilter, setRegionFilter] = useState<RegionFilter>('All India');
  const [stateQuery, setStateQuery] = useState('');
  const [showAllStates, setShowAllStates] = useState(false);

  const [theme, setTheme] = useState<ThemeFilter>('All trips');
  const [maxDays, setMaxDays] = useState(30);
  const [maxPricePerPerson, setMaxPricePerPerson] = useState(120000);
  const [modeFilter, setModeFilter] = useState('Any transport');
  const [sortBy, setSortBy] = useState<SortOption>('Featured');
  const [savedOnly, setSavedOnly] = useState(false);

  const [liveImages, setLiveImages] = useState<Record<string, string>>({});
  const [quotes, setQuotes] = useState<TripResult[] | null>(null);
  const [loadingQuotes, setLoadingQuotes] = useState(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [dynamicRoute, setDynamicRoute] = useState<{
    pkg: CuratedPackage;
    quote: TripResult;
  } | null>(null);
  const [loadingDynamicRoute, setLoadingDynamicRoute] = useState(false);
  const [previewItem, setPreviewItem] = useState<{
    pkg: CuratedPackage;
    quote: TripResult;
  } | null>(null);
  const [applyingPkg, setApplyingPkg] = useState(false);

  const collectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const titles = Array.from(
      new Set([
        ...ALL_INDIA_STATES.map((s) => s.wikiTitle),
        ...CURATED_PACKAGES.map((p) => p.wikiTitle),
        ...FEATURED_SPOTLIGHTS.map((s) => s.wikiTitle),
      ])
    );
    requestLiveImages(titles)
      .then((imgs) => setLiveImages(imgs))
      .catch(() => {
        // Fallback images remain active if live fetch fails
      });
  }, []);

  const buildPackagePlan = (pkg: CuratedPackage): TripParams => ({
    ...createFreshTripParams(),
    origin: searchOrigin || 'Mumbai',
    start: searchStart,
    travelers: Math.max(1, Math.min(25, searchTravelers)),
    dest: pkg.dest,
    days: pkg.days,
    stay: pkg.stay,
    transport: pkg.transport,
    interests: pkg.interests,
    pace: pkg.theme === 'Slow travel' ? 'Relaxed' : 'Balanced',
    budget: (30000 * Math.max(1, searchTravelers)) / 2,
  });

  const loadQuotes = async () => {
    const cleanOrigin = searchOrigin.trim();
    if (cleanOrigin.length < 2) return;
    setLoadingQuotes(true);
    setQuoteError(null);
    try {
      const results = await requestExploreQuotes(
        CURATED_PACKAGES.map(buildPackagePlan)
      );
      setQuotes(results);
    } catch (err: unknown) {
      setQuoteError(
        err instanceof Error ? err.message : 'Unable to calculate trip prices.'
      );
    } finally {
      setLoadingQuotes(false);
    }
  };

  const didInitialQuoteRef = useRef(false);
  useEffect(() => {
    if (searchOrigin.trim().length < 2) return;
    if (!didInitialQuoteRef.current) {
      didInitialQuoteRef.current = true;
      void loadQuotes();
      return;
    }
    const timer = window.setTimeout(() => {
      void loadQuotes();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchOrigin, searchStart, searchTravelers]);

  const filteredStates = useMemo(() => {
    const q = stateQuery.trim().toLowerCase();
    return ALL_INDIA_STATES.filter((item) => {
      const regionMatch =
        regionFilter === 'All India' || item.region === regionFilter;
      const textMatch =
        !q ||
        item.state.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return regionMatch && textMatch;
    });
  }, [regionFilter, stateQuery]);

  const visibleStates = showAllStates
    ? filteredStates
    : filteredStates.slice(0, 8);

  const filteredPackages = useMemo(() => {
    if (!quotes) return [];
    const items = CURATED_PACKAGES.map((pkg, idx) => ({
      pkg,
      quote: quotes[idx],
    })).filter(({ pkg, quote }) => {
      if (!quote) return false;
      const perPerson = quote.b.total / quote.p.travelers;
      return (
        (searchDest === 'Anywhere' ||
          pkg.dest === searchDest ||
          pkg.stateName === searchDest) &&
        (theme === 'All trips' || pkg.theme === theme) &&
        pkg.days <= maxDays &&
        perPerson <= maxPricePerPerson &&
        (modeFilter === 'Any transport' || quote.t.pick.mode === modeFilter) &&
        (!savedOnly ||
          savedIds.includes(`pkg-${pkg.id}`) ||
          savedIds.includes(pkg.dest))
      );
    });

    if (sortBy === 'Lowest price') {
      items.sort((a, b) => a.quote.b.total - b.quote.b.total);
    } else if (sortBy === 'Shortest trip') {
      items.sort((a, b) => a.pkg.days - b.pkg.days);
    }
    return items;
  }, [
    quotes,
    searchDest,
    theme,
    maxDays,
    maxPricePerPerson,
    modeFilter,
    savedOnly,
    savedIds,
    sortBy,
  ]);

  const spotlight = FEATURED_SPOTLIGHTS[spotlightIndex];
  const spotlightImage = resolvePhotoUrl(
    liveImages,
    spotlight.wikiTitle,
    spotlight.image
  );

  const buildDynamicRoute = async (
    destCity: string
  ): Promise<{ pkg: CuratedPackage; quote: TripResult } | null> => {
    const stateMeta = ALL_INDIA_STATES.find((s) => s.city === destCity);
    if (!stateMeta) return null;

    const params: TripParams = {
      ...createFreshTripParams(),
      origin: searchOrigin.trim() || 'Mumbai',
      dest: stateMeta.city,
      start: searchStart,
      travelers: Math.max(1, Math.min(25, searchTravelers || 2)),
      days: 4,
      stay: 'Budget Hotel',
      transport: 'No preference',
      interests: [stateMeta.primaryInterest, 'Food', 'Culture'],
      pace: 'Balanced',
    };

    const quote = await requestTripPlan(params, undefined, {
      livePricing: true,
      liveImages: true,
    });

    const themeMap: Record<string, CuratedPackage['theme']> = {
      Beaches: 'Coastal',
      History: 'Heritage',
      Adventure: 'Mountains',
      Nature: 'Slow travel',
      Culture: 'Culture & Wildlife',
    };

    const pkg: CuratedPackage = {
      id: 9000 + ALL_INDIA_STATES.findIndex((s) => s.city === destCity),
      dest: stateMeta.city,
      stateName: stateMeta.state,
      title: `${stateMeta.state}: ${stateMeta.city} explorer`,
      theme: themeMap[stateMeta.primaryInterest] || 'Culture & Wildlife',
      days: params.days,
      stay: quote.h.pick.type,
      transport: quote.t.pick.mode,
      interests: params.interests,
      summary: stateMeta.summary,
      image: quote.heroImage || stateMeta.fallbackImage,
      wikiTitle: stateMeta.wikiTitle,
    };

    return { pkg, quote };
  };

  useEffect(() => {
    if (searchDest === 'Anywhere') {
      setDynamicRoute(null);
      return;
    }
    const hasCurated = CURATED_PACKAGES.some(
      (pkg) => pkg.dest === searchDest || pkg.stateName === searchDest
    );
    if (hasCurated) {
      setDynamicRoute(null);
      return;
    }

    if (searchOrigin.trim().length < 2) return;

    let cancelled = false;
    setLoadingDynamicRoute(true);
    setQuoteError(null);
    const timer = window.setTimeout(() => {
      void buildDynamicRoute(searchDest)
        .then((res) => {
          if (!cancelled) setDynamicRoute(res);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setQuoteError(
              err instanceof Error
                ? err.message
                : 'Unable to calculate route for this destination.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingDynamicRoute(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchDest, searchOrigin, searchStart, searchTravelers]);

  const displayedPackages = useMemo(() => {
    if (
      dynamicRoute &&
      searchDest !== 'Anywhere' &&
      dynamicRoute.pkg.dest === searchDest
    ) {
      return [dynamicRoute];
    }
    return filteredPackages;
  }, [dynamicRoute, filteredPackages, searchDest]);

  const handleQuickSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchOrigin.trim().length < 2) {
      setQuoteError('Enter an origin city with at least 2 characters.');
      collectionRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    setTheme('All trips');
    setMaxDays(30);
    setMaxPricePerPerson(120000);
    setModeFilter('Any transport');
    setSavedOnly(false);
    setQuoteError(null);

    collectionRef.current?.scrollIntoView({ behavior: 'smooth' });

    if (searchDest !== 'Anywhere') {
      const hasCurated = CURATED_PACKAGES.some(
        (pkg) => pkg.dest === searchDest || pkg.stateName === searchDest
      );
      if (!hasCurated) {
        setLoadingDynamicRoute(true);
        try {
          const built = await buildDynamicRoute(searchDest);
          setDynamicRoute(built);
        } catch (err: unknown) {
          setQuoteError(
            err instanceof Error
              ? err.message
              : 'Unable to build route for this destination.'
          );
        } finally {
          setLoadingDynamicRoute(false);
        }
        return;
      }
    }

    await loadQuotes();
  };

  const resetFilters = () => {
    setTheme('All trips');
    setMaxDays(30);
    setMaxPricePerPerson(120000);
    setModeFilter('Any transport');
    setSortBy('Featured');
    setSavedOnly(false);
    setSearchDest('Anywhere');
    setDynamicRoute(null);
  };

  const handleSavePackageToTrip = async (quote: TripResult) => {
    setApplyingPkg(true);
    try {
      const fresh = await requestTripPlan(quote.p, undefined, {
        livePricing: true,
        liveImages: true,
      });
      setPreviewItem(null);
      onSelectTrip(fresh);
    } catch (err: unknown) {
      setQuoteError(
        err instanceof Error ? err.message : 'Unable to open live trip.'
      );
    } finally {
      setApplyingPkg(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Destination Spotlight Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-slate-900 text-white min-h-[340px] flex items-end">
        <img
          src={spotlightImage}
          alt={spotlight.label}
          onError={(e) => {
            if (e.currentTarget.dataset.fbApplied) return;
            e.currentTarget.dataset.fbApplied = '1';
            e.currentTarget.src = spotlight.image;
          }}
          className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/60 to-slate-900/15"
        />
        <div className="relative z-10 w-full p-6 sm:p-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <p className="text-xs font-medium text-amber-200 tracking-wide">
              Destination Spotlight · {spotlight.stateName}
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-balance leading-[1.08]">
              {spotlight.heading}
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-md">
              {spotlight.desc}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSearchDest(spotlight.city);
                  setTheme('All trips');
                  setSavedOnly(false);
                  collectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 whitespace-nowrap"
              >
                <span>Explore {spotlight.city} trips</span>
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenPlanner({
                    ...createFreshTripParams(),
                    origin: searchOrigin,
                    dest: spotlight.city,
                    start: searchStart,
                    travelers: searchTravelers,
                  })
                }
                className="rounded-lg border border-white/30 bg-slate-950/40 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-950/60 whitespace-nowrap"
              >
                Plan live {spotlight.stateName} route
              </button>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-200">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>{spotlight.label}</span>
            </div>
            <div
              className="flex items-center gap-2"
              role="group"
              aria-label="Spotlight slides"
            >
              {FEATURED_SPOTLIGHTS.map((item, idx) => (
                <button
                  key={item.city}
                  type="button"
                  aria-label={`Show ${item.city} spotlight`}
                  aria-pressed={spotlightIndex === idx}
                  onClick={() => setSpotlightIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-200 ${
                    spotlightIndex === idx
                      ? 'w-7 bg-white'
                      : 'w-2.5 bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Inline Quick Search Strip */}
      <form
        onSubmit={handleQuickSearch}
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <label className="block text-xs font-medium text-slate-600">
            Leaving from
            <input
              type="text"
              required
              maxLength={80}
              value={searchOrigin}
              onChange={(e) => setSearchOrigin(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600">
            State or city
            <select
              value={searchDest}
              onChange={(e) => setSearchDest(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              <option value="Anywhere">All India collection</option>
              {ALL_INDIA_STATES.map((item) => (
                <option key={item.state} value={item.city}>
                  {item.state} ({item.city})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            First day of trip
            <input
              type="date"
              required
              value={searchStart}
              onChange={(e) => setSearchStart(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Travelers
            <input
              type="number"
              min={1}
              max={25}
              required
              value={searchTravelers}
              onChange={(e) => setSearchTravelers(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </label>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Search className="h-4 w-4" />
            <span>Explore routes</span>
          </button>
        </div>
      </form>

      {/* All-India States & UTs Directory */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-700">
              All-India Coverage · {ALL_INDIA_STATES.length} States &amp; UTs
            </p>
            <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
              Explore across India
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={stateQuery}
              onChange={(e) => {
                setStateQuery(e.target.value);
                setShowAllStates(true);
              }}
              placeholder="Search state or city..."
              aria-label="Search Indian states and cities"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none w-52"
            />
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {(
                [
                  'All India',
                  'North',
                  'South',
                  'East & Northeast',
                  'West',
                  'Central & Islands',
                ] as RegionFilter[]
              ).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRegionFilter(r);
                    setShowAllStates(true);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    regionFilter === r
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {visibleStates.map((item) => {
            const imgUrl = resolvePhotoUrl(
              liveImages,
              item.wikiTitle,
              item.fallbackImage
            );
            const stateSaved = savedIds.includes(item.city);
            return (
              <div
                key={item.state}
                className="group relative rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => onToggleSave(item.city)}
                  aria-label={`Toggle saved ${item.state}`}
                  aria-pressed={stateSaved}
                  className={`absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                    stateSaved
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-white/70 bg-white/95 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${stateSaved ? 'fill-current' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenPlanner({
                      ...createFreshTripParams(),
                      origin: searchOrigin,
                      dest: item.city,
                      start: searchStart,
                      travelers: searchTravelers,
                      interests: [item.primaryInterest, 'Food', 'Culture'],
                    })
                  }
                  className="text-left"
                >
                  <div className="relative h-32 w-full overflow-hidden bg-slate-100">
                    <img
                      src={imgUrl}
                      alt={`${item.city}, ${item.state}`}
                      onError={(e) => {
                        if (e.currentTarget.dataset.fbApplied) return;
                        e.currentTarget.dataset.fbApplied = '1';
                        e.currentTarget.src = item.fallbackImage;
                      }}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent"
                    />
                    <div className="absolute bottom-2.5 left-3 right-3 text-white">
                      <p className="text-sm font-bold leading-tight">
                        {item.state}
                      </p>
                      <p className="text-xs text-slate-200">
                        {item.city} · {item.category}
                      </p>
                    </div>
                  </div>
                  <div className="p-3.5">
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {filteredStates.length > 8 && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllStates((prev) => !prev)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showAllStates
                ? 'Show compact view'
                : `Show all ${filteredStates.length} states & territories`}
            </button>
          </div>
        )}
      </section>

      {/* Curated Trip Collection & Filter Rail */}
      <section ref={collectionRef} className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-700">
              Trip Collection
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {searchDest === 'Anywhere'
                  ? 'Curated itineraries across India'
                  : `Routes from ${searchOrigin || 'Mumbai'} to ${searchDest}`}
              </h2>
              {searchDest !== 'Anywhere' && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDest('Anywhere');
                    setDynamicRoute(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Show all India
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70"
              role="tablist"
              aria-label="Itinerary themes"
            >
              {(
                [
                  'All trips',
                  'Coastal',
                  'Heritage',
                  'Mountains',
                  'Slow travel',
                  'Culture & Wildlife',
                ] as ThemeFilter[]
              ).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={theme === t}
                  onClick={() => setTheme(t)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    theme === t
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
          {/* Filter Panel */}
          <aside className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <SlidersHorizontal className="h-4 w-4 text-slate-500" />
                <span>Filters</span>
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span>Max duration</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {maxDays} days
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                value={maxDays}
                onChange={(e) => setMaxDays(Number(e.target.value))}
                aria-label="Maximum trip duration in days"
                className="w-full accent-blue-700"
              />
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span>Budget per person</span>
                <span className="font-mono tabular-nums text-slate-900">
                  ₹{maxPricePerPerson.toLocaleString('en-IN')}
                </span>
              </div>
              <input
                type="range"
                min={2000}
                max={120000}
                step={500}
                value={maxPricePerPerson}
                onChange={(e) => setMaxPricePerPerson(Number(e.target.value))}
                aria-label="Maximum budget per person"
                className="w-full accent-blue-700"
              />
            </div>

            <label className="block border-t border-slate-100 pt-4 text-xs font-medium text-slate-700">
              Transport mode
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {['Any transport', 'Train', 'Bus', 'Flight', 'Car'].map(
                  (mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="flex items-center gap-2.5 border-t border-slate-100 pt-4 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={savedOnly}
                onChange={(e) => setSavedOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-blue-700"
              />
              <span>Saved trips only</span>
            </label>
          </aside>

          {/* Packages Grid */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p
                className="text-sm text-slate-600 tabular-nums"
                aria-live="polite"
              >
                {loadingQuotes || loadingDynamicRoute
                  ? 'Loading curated itineraries across India...'
                  : `${displayedPackages.length} ${
                      displayedPackages.length === 1 ? 'itinerary' : 'itineraries'
                    }`}
              </p>

              <label className="flex items-center gap-2 text-sm text-slate-600">
                <span>Sort by</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="Featured">Featured</option>
                  <option value="Lowest price">Lowest price</option>
                  <option value="Shortest trip">Shortest trip</option>
                </select>
              </label>
            </div>

            {quoteError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-red-900">{quoteError}</p>
                <button
                  type="button"
                  onClick={() => void loadQuotes()}
                  className="rounded-lg bg-white border border-red-200 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-100"
                >
                  Retry search
                </button>
              </div>
            ) : loadingQuotes || loadingDynamicRoute ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[0, 1, 2, 3].map((skeleton) => (
                  <div
                    key={skeleton}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse"
                  >
                    <div className="h-48 bg-slate-200" />
                    <div className="p-5 space-y-3">
                      <div className="h-3 w-32 bg-slate-200 rounded" />
                      <div className="h-5 w-48 bg-slate-200 rounded" />
                      <div className="h-4 w-full bg-slate-100 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : displayedPackages.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  No trips match these filters
                </h3>
                <p className="text-sm text-slate-600">
                  Broaden your budget, transport preference, or state filter —
                  or click any Indian state above to build a custom live trip.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {displayedPackages.map(({ pkg, quote }) => {
                  const isDynamic = pkg.id >= 9000;
                  const bookmarkKey = isDynamic ? pkg.dest : `pkg-${pkg.id}`;
                  const isSaved = savedIds.includes(bookmarkKey);
                  const perPerson = quote.b.total / quote.p.travelers;
                  const pkgImage = resolvePhotoUrl(
                    liveImages,
                    pkg.wikiTitle,
                    pkg.image
                  );

                  return (
                    <article
                      key={pkg.id}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between transition-shadow duration-150 hover:shadow-sm"
                    >
                      <div>
                        <div className="relative h-48 overflow-hidden bg-slate-100">
                          <button
                            type="button"
                            onClick={() => setPreviewItem({ pkg, quote })}
                            className="block h-full w-full text-left"
                          >
                            <img
                              src={pkgImage}
                              alt={pkg.title}
                              onError={(e) => {
                                if (e.currentTarget.dataset.fbApplied) return;
                                e.currentTarget.dataset.fbApplied = '1';
                                e.currentTarget.src = pkg.image;
                              }}
                              className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleSave(bookmarkKey)}
                            aria-label={`Toggle saved ${pkg.title}`}
                            aria-pressed={isSaved}
                            className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                              isSaved
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-white/70 bg-white/95 text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            <Bookmark
                              className={`h-4 w-4 ${
                                isSaved ? 'fill-current' : ''
                              }`}
                            />
                          </button>
                        </div>

                        <div className="p-5 space-y-2">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span>{pkg.stateName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{pkg.theme}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {pkg.days} days / {pkg.days - 1} nights
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setPreviewItem({ pkg, quote })}
                            className="text-left"
                          >
                            <h3 className="text-lg font-bold tracking-tight text-slate-900 hover:text-blue-700">
                              {pkg.title}
                            </h3>
                          </button>

                          <p className="text-sm text-slate-600 leading-relaxed">
                            {pkg.summary}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-slate-100 px-5 py-3.5">
                        <div>
                          <span className="block text-xs text-slate-500">
                            Est. per person
                          </span>
                          <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                            {formatTripMoney(
                              perPerson,
                              quote.p.currency,
                              quote.rate
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewItem({ pkg, quote })}
                          className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                        >
                          View trip
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Package Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pkg-preview-title"
        >
          <div className="relative w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4">
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              aria-label="Close trip preview"
              className="absolute right-4 top-4 rounded-lg p-2 bg-white/90 text-slate-600 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>

            <img
              src={resolvePhotoUrl(
                liveImages,
                previewItem.pkg.wikiTitle,
                previewItem.pkg.image
              )}
              alt={previewItem.pkg.title}
              onError={(e) => {
                if (e.currentTarget.dataset.fbApplied) return;
                e.currentTarget.dataset.fbApplied = '1';
                e.currentTarget.src = previewItem.pkg.image;
              }}
              className="h-56 w-full rounded-xl object-cover"
            />

            <div className="space-y-1">
              <p className="text-xs text-slate-500">
                {previewItem.pkg.stateName} · {previewItem.pkg.theme} ·{' '}
                {previewItem.pkg.days} days
              </p>
              <h2
                id="pkg-preview-title"
                className="text-2xl font-bold tracking-tight text-slate-900"
              >
                {previewItem.pkg.title}
              </h2>
              <p className="text-sm text-slate-600">{previewItem.pkg.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-y border-slate-200 py-3 text-sm text-slate-700 tabular-nums">
              <span>
                Mode: <strong>{previewItem.quote.t.pick.mode}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Stay: <strong>{previewItem.quote.h.pick.type}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Total:{' '}
                <strong className="font-mono">
                  {formatTripMoney(
                    previewItem.quote.b.total,
                    previewItem.quote.p.currency,
                    previewItem.quote.rate
                  )}
                </strong>{' '}
                ({previewItem.quote.p.travelers} travelers)
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {previewItem.quote.d.map((day) => (
                <div key={day.day} className="py-2.5 text-sm">
                  <span className="font-semibold text-slate-900 tabular-nums mr-3">
                    Day {day.day}
                  </span>
                  <span className="text-slate-600">
                    {day.visits.map((v) => v.name).join(' · ') ||
                      'Free exploration'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={applyingPkg}
                onClick={() => void handleSavePackageToTrip(previewItem.quote)}
                className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
              >
                {applyingPkg
                  ? 'Opening itinerary...'
                  : 'Open in My Trip'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onToggleSave(
                    previewItem.pkg.id >= 9000
                      ? previewItem.pkg.dest
                      : `pkg-${previewItem.pkg.id}`
                  )
                }
                aria-pressed={savedIds.includes(
                  previewItem.pkg.id >= 9000
                    ? previewItem.pkg.dest
                    : `pkg-${previewItem.pkg.id}`
                )}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2.5 text-sm font-semibold whitespace-nowrap ${
                  savedIds.includes(
                    previewItem.pkg.id >= 9000
                      ? previewItem.pkg.dest
                      : `pkg-${previewItem.pkg.id}`
                  )
                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                    : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`h-4 w-4 ${
                    savedIds.includes(
                      previewItem.pkg.id >= 9000
                        ? previewItem.pkg.dest
                        : `pkg-${previewItem.pkg.id}`
                    )
                      ? 'fill-current text-blue-700'
                      : ''
                  }`}
                />
                <span>
                  {savedIds.includes(
                    previewItem.pkg.id >= 9000
                      ? previewItem.pkg.dest
                      : `pkg-${previewItem.pkg.id}`
                  )
                    ? 'Saved'
                    : 'Save trip'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const params = previewItem.quote.p;
                  setPreviewItem(null);
                  onOpenPlanner(params);
                }}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                Customize trip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
