import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ExternalLink, LocateFixed, Navigation } from 'lucide-react';
import { formatTripMoney } from '../data/catalog';
import { requestDrivingRoute } from '../lib/api';
import type { TripResult } from '../types/trip';

interface ItineraryMapTabProps {
  trip: TripResult;
}

type LocationKind = 'All locations' | 'Stay' | 'Attraction' | 'Transport';

interface MapStop {
  kind: 'Stay' | 'Attraction' | 'Transport';
  orderNum?: number;
  dayNum?: number;
  name: string;
  coords: [number, number];
  note: string;
}

interface DayRouteSummary {
  day: number;
  color: string;
  distanceKm: number;
  durationMin: number;
  provider: 'osrm' | 'straight';
}

const KIND_COLORS: Record<'Stay' | 'Attraction' | 'Transport', string> = {
  Stay: '#9333ea',
  Attraction: '#16a34a',
  Transport: '#1d4ed8',
};

const ROUTE_COLORS = ['#1d4ed8', '#0d9488', '#d97706', '#7c3aed', '#e11d48'];

export function ItineraryMapTab({ trip }: ItineraryMapTabProps) {
  const [selectedDay, setSelectedDay] = useState<string>('All days');
  const [selectedKind, setSelectedKind] =
    useState<LocationKind>('All locations');
  const [routeSummaries, setRouteSummaries] = useState<DayRouteSummary[]>([]);
  const [routeStatus, setRouteStatus] = useState<string>(
    'Select a stop below to center the map and inspect route legs.'
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef<L.CircleMarker[]>([]);

  const fmt = (v: number) => formatTripMoney(v, trip.p.currency, trip.rate);

  useEffect(() => {
    setSelectedDay('All days');
  }, [trip.p.dest, trip.p.days, trip.p.start]);

  const filteredDays = useMemo(
    () =>
      trip.d.filter(
        (d) => selectedDay === 'All days' || selectedDay === `Day ${d.day}`
      ),
    [trip.d, selectedDay]
  );

  const stops = useMemo<MapStop[]>(() => {
    let stopCounter = 1;
    const list: MapStop[] = [
      {
        kind: 'Stay',
        name: `${trip.p.dest} ${trip.h.pick.type.toLowerCase()} area`,
        coords: trip.h.pick.coords,
        note: `${fmt(trip.h.pick.rate)} / night · stay base`,
      },
      {
        kind: 'Transport',
        name: trip.hub[0],
        coords: [trip.hub[1], trip.hub[2]],
        note: 'Destination arrival hub',
      },
      ...filteredDays.flatMap((d) =>
        d.visits.map((v) => ({
          kind: 'Attraction' as const,
          orderNum: stopCounter++,
          dayNum: d.day,
          name: v.name,
          coords: v.coords,
          note: `Day ${d.day} · ${v.time} · ${v.category}`,
        }))
      ),
    ];

    if (trip.origin && selectedDay === 'All days') {
      list.push({
        kind: 'Transport',
        name: trip.p.origin,
        coords: trip.origin,
        note: `Departure city · ${trip.t.pick.mode}`,
      });
    }

    return list.filter(
      (item) => selectedKind === 'All locations' || item.kind === selectedKind
    );
  }, [trip, filteredDays, selectedDay, selectedKind]);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      scrollWheelZoom: false,
    }).setView(trip.center, 11);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
      .on('tileerror', () => {
        setRouteStatus(
          'Map tiles are slow to respond; route lines and stop pins remain active below.'
        );
      })
      .addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const markerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    routeLayerRef.current = routeGroup;
    markerLayerRef.current = markerGroup;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      markerLayerRef.current = null;
    };
  }, [trip.center]);

  useEffect(() => {
    const map = mapRef.current;
    const markerGroup = markerLayerRef.current;
    const routeGroup = routeLayerRef.current;
    if (!map || !markerGroup || !routeGroup) return;

    markerGroup.clearLayers();
    routeGroup.clearLayers();
    markerRefs.current = [];
    setRouteSummaries([]);
    let cancelled = false;

    const newMarkers = stops.map((stop) => {
      const dayColor =
        stop.dayNum !== undefined
          ? ROUTE_COLORS[(stop.dayNum - 1) % ROUTE_COLORS.length]
          : KIND_COLORS[stop.kind];

      const marker = L.circleMarker(stop.coords, {
        radius: stop.kind === 'Attraction' ? 9 : 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: stop.kind === 'Attraction' ? dayColor : KIND_COLORS[stop.kind],
        fillOpacity: 1,
      });

      if (stop.orderNum !== undefined) {
        marker.bindTooltip(`${stop.orderNum}`, {
          permanent: true,
          direction: 'top',
          offset: [0, -8],
          className: 'humsafar-map-pin-label',
        });
      }

      const popupEl = document.createElement('div');
      const titleEl = document.createElement('strong');
      titleEl.textContent =
        stop.orderNum !== undefined ? `${stop.orderNum}. ${stop.name}` : stop.name;
      const br = document.createElement('br');
      const noteEl = document.createElement('span');
      noteEl.textContent = stop.note;
      popupEl.append(titleEl, br, noteEl);

      marker.bindPopup(popupEl);
      marker.addTo(markerGroup);
      return marker;
    });
    markerRefs.current = newMarkers;

    const nearby = stops.filter((s) => s.name !== trip.p.origin);
    if (nearby.length > 0) {
      map.fitBounds(
        L.latLngBounds(nearby.map((s) => s.coords)).pad(0.22),
        { maxZoom: 14 }
      );
    } else {
      map.setView(trip.center, 11);
    }
    window.setTimeout(() => map.invalidateSize(), 80);

    // Draw arrival hub -> stay connector when showing all layers
    if (selectedKind === 'All locations' && selectedDay === 'All days') {
      const hubCoords: [number, number] = [trip.hub[1], trip.hub[2]];
      const stayCoords = trip.h.pick.coords;
      const sameSpot =
        Math.abs(hubCoords[0] - stayCoords[0]) < 0.001 &&
        Math.abs(hubCoords[1] - stayCoords[1]) < 0.001;
      if (!sameSpot) {
        const hubLine = L.polyline([hubCoords, stayCoords], {
          color: '#64748b',
          weight: 2.5,
          dashArray: '5 6',
          opacity: 0.75,
        });
        hubLine.bindPopup(
          `Arrival transfer: ${trip.hub[0]} → Stay area`
        );
        hubLine.addTo(routeGroup);
      }
    }

    if (selectedKind === 'All locations' || selectedKind === 'Attraction') {
      const daysWithStops = filteredDays.filter((d) => d.visits.length >= 1);
      if (daysWithStops.length === 0) {
        setRouteStatus('No sightseeing stops match the selected filter.');
        return;
      }

      setRouteStatus(
        'Showing daily driving routes from your stay area through each stop in visiting order.'
      );

      for (const day of daysWithStops) {
        const color = ROUTE_COLORS[(day.day - 1) % ROUTE_COLORS.length];
        const waypoints: Array<[number, number]> = [
          trip.h.pick.coords,
          ...day.visits.map((v) => v.coords),
        ];

        // Immediate dashed path so routes appear instantaneously even while road geometry loads
        const fallbackLine = L.polyline(waypoints, {
          color,
          weight: 3.5,
          dashArray: '6 6',
          opacity: 0.75,
        });
        fallbackLine.addTo(routeGroup);

        requestDrivingRoute(waypoints)
          .then((route) => {
            if (cancelled) return;
            routeGroup.removeLayer(fallbackLine);

            const roadLine = L.geoJSON(route.geometry, {
              style: {
                color,
                weight: 4.5,
                opacity: 0.9,
                dashArray: route.provider === 'straight' ? '6 6' : undefined,
              },
            });
            const distanceKm = Number((route.distance / 1000).toFixed(1));
            const durationMin = Math.max(5, Math.round(route.duration / 60));
            const routeLabel = document.createElement('span');
            routeLabel.textContent = `Day ${day.day} route · ${distanceKm} km · ~${durationMin} min drive`;
            roadLine.bindPopup(routeLabel);
            roadLine.addTo(routeGroup);

            setRouteSummaries((prev) =>
              [
                ...prev.filter((x) => x.day !== day.day),
                {
                  day: day.day,
                  color,
                  distanceKm,
                  durationMin,
                  provider: route.provider,
                },
              ].sort((a, b) => a.day - b.day)
            );
          })
          .catch(() => {
            // Keep dashed waypoint connector visible cleanly
          });
      }
    } else {
      setRouteStatus('Filtered to single location layer.');
    }

    return () => {
      cancelled = true;
    };
  }, [stops, filteredDays, selectedKind, selectedDay, trip]);

  const handleResetBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const nearby = stops.filter((s) => s.name !== trip.p.origin);
    const target = nearby.length > 0 ? nearby : stops;
    if (target.length > 0) {
      map.fitBounds(
        L.latLngBounds(target.map((s) => s.coords)).pad(0.18),
        { maxZoom: 14 }
      );
    } else {
      map.setView(trip.center, 11);
    }
  };

  const focusStop = (index: number) => {
    const map = mapRef.current;
    const marker = markerRefs.current[index];
    if (!map || !marker) return;
    map.setView(marker.getLatLng(), 14);
    marker.openPopup();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Interactive route map
          </h2>
          <p className="text-xs text-slate-500">
            Day-by-day driving routes connecting your stay base and sightseeing stops
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Day</span>
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-900"
            >
              <option value="All days">All days</option>
              {trip.d.map((d) => (
                <option key={d.day} value={`Day ${d.day}`}>
                  Day {d.day}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Layer</span>
            <select
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value as LocationKind)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-900"
            >
              {(
                [
                  'All locations',
                  'Stay',
                  'Attraction',
                  'Transport',
                ] as LocationKind[]
              ).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleResetBounds}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            <span>Fit route</span>
          </button>
        </div>
      </div>

      <div
        ref={mapContainerRef}
        className="h-[400px] w-full rounded-xl border border-slate-200 bg-slate-100 overflow-hidden"
      />

      {routeSummaries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          {routeSummaries.map((item) => (
            <button
              key={item.day}
              type="button"
              onClick={() => setSelectedDay(`Day ${item.day}`)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 tabular-nums"
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="font-semibold text-slate-900">
                Day {item.day}
              </span>
              <span>
                {item.distanceKm} km · ~{item.durationMin} min
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <p aria-live="polite" className="inline-flex items-center gap-1.5">
          <Navigation className="h-3.5 w-3.5 text-blue-700 shrink-0" />
          <span>{routeStatus}</span>
        </p>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-green-600"
              aria-hidden="true"
            />
            Day stops (numbered)
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-purple-600"
              aria-hidden="true"
            />
            Stay zone
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-blue-700"
              aria-hidden="true"
            />
            Transit hub
          </span>
        </div>
      </div>

      <div className="divide-y divide-slate-100 border-t border-slate-200">
        {stops.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">
            No locations match the selected filter.
          </p>
        ) : (
          stops.map((stop, idx) => (
            <div
              key={`${stop.kind}-${stop.name}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {stop.orderNum !== undefined && (
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white shrink-0"
                    style={{
                      backgroundColor:
                        stop.dayNum !== undefined
                          ? ROUTE_COLORS[(stop.dayNum - 1) % ROUTE_COLORS.length]
                          : KIND_COLORS.Attraction,
                    }}
                  >
                    {stop.orderNum}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => focusStop(idx)}
                  className="font-semibold text-blue-700 hover:underline text-left"
                >
                  {stop.name}
                </button>
                <span className="text-xs text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-slate-600">
                  {stop.kind}
                </span>
                <span className="text-xs text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-slate-500">{stop.note}</span>
              </div>
              <a
                href={`https://www.openstreetmap.org/?mlat=${stop.coords[0]}&mlon=${stop.coords[1]}#map=15/${stop.coords[0]}/${stop.coords[1]}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700 whitespace-nowrap"
              >
                <span>OpenStreetMap</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
