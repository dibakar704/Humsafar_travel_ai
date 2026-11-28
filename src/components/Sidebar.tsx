import { Bookmark, Compass, Luggage, MessageCircle, X } from 'lucide-react';
import { formatTripMoney } from '../data/catalog';
import type { TripResult } from '../types/trip';
import { BrandLogo } from './BrandLogo';

export type DashboardTab = 'explore' | 'my-trip' | 'ai-planner' | 'saved';

interface SidebarProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  activeTrip: TripResult | null;
  savedCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'my-trip', label: 'My Trip', icon: Luggage },
  { id: 'ai-planner', label: 'Ask Humsafar AI', icon: MessageCircle },
  { id: 'saved', label: 'Saved Trips', icon: Bookmark },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  activeTrip,
  savedCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <button
            type="button"
            onClick={() => {
              onSelectTab('explore');
              onCloseMobile();
            }}
            className="flex items-center text-left focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2 rounded-lg"
          >
            <BrandLogo />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Dashboard navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'saved' && savedCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {savedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-4 px-2">
        {activeTrip ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">Active route</p>
            <p className="text-sm font-semibold text-slate-900 truncate">
              {activeTrip.p.origin} → {activeTrip.p.dest}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {activeTrip.p.days} days · {activeTrip.p.travelers} travelers ·{' '}
              {formatTripMoney(
                activeTrip.b.total,
                activeTrip.p.currency,
                activeTrip.rate
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectTab('my-trip');
                onCloseMobile();
              }}
              className="mt-1 inline-flex text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline"
            >
              Open itinerary
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">No active trip</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Select any Indian state or build a custom route for your trip.
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[82vw] h-full">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
