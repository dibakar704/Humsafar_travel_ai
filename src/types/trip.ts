export type CurrencyCode = 'INR' | 'USD' | 'EUR';
export type TravelPace = 'Relaxed' | 'Balanced' | 'Packed';
export type TransportMode = 'No preference' | 'Train' | 'Bus' | 'Car' | 'Flight';
export type StayType =
  | 'Hostel'
  | 'Budget Hotel'
  | 'Standard Hotel'
  | 'Premium Hotel'
  | 'Resort';

export type IndiaRegion =
  | 'North'
  | 'South'
  | 'East & Northeast'
  | 'West'
  | 'Central & Islands';

export interface TripParams {
  origin: string;
  dest: string;
  start: string;
  days: number;
  travelers: number;
  budget: number;
  currency: CurrencyCode;
  transport: TransportMode;
  stay: StayType;
  pace: TravelPace;
  interests: string[];
  notes?: string;
  economy?: boolean;
  include?: string[];
  omit?: string[];
  excluded?: string[];
}

export interface TransportOffer {
  mode: Exclude<TransportMode, 'No preference'>;
  cost: number;
  hours: number;
  sourceNote?: string;
}

export interface AccommodationOffer {
  type: StayType;
  name: string;
  rate: number;
  cost: number;
  coords: [number, number];
}

export interface VisitStop {
  name: string;
  coords: [number, number];
  category: string;
  time: string;
  minutes: number;
  cost: number;
  photoUrl?: string;
}

export interface DayPlan {
  day: number;
  visits: VisitStop[];
  meals: number;
  local: number;
}

export interface BudgetSummary {
  parts: Record<string, number>;
  total: number;
}

export interface GroundSource {
  title: string;
  uri: string;
}

export interface PricingMeta {
  mode: 'live-grounded' | 'live-fx-estimated';
  updatedAt: string;
  fxRates: Record<CurrencyCode, number>;
  note: string;
  sources: GroundSource[];
}

export interface PhotoEntry {
  src: string;
  caption: string;
  location: string;
}

export interface TripResult {
  p: TripParams;
  t: {
    offers: TransportOffer[];
    pick: TransportOffer;
  };
  h: {
    offers: AccommodationOffer[];
    pick: AccommodationOffer;
  };
  d: DayPlan[];
  b: BudgetSummary;
  log: [string, string][];
  warnings: string[];
  rate: number;
  origin: [number, number];
  hub: [string, number, number];
  center: [number, number];
  interpreter?: string;
  stateName?: string;
  heroImage?: string;
  gallery?: PhotoEntry[];
  pricingMeta?: PricingMeta;
}

export interface ChangeHistoryItem {
  id: string;
  msg: string;
  oldTotal: number;
  newTotal: number;
  reason: string;
  interpreter: string;
  timestamp: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  sources?: GroundSource[];
  tripChange?: {
    origin: string;
    dest: string;
    days: number;
    oldTotal?: number;
    newTotal: number;
    currency: CurrencyCode;
    rate: number;
    summary: string;
  };
}

export interface CuratedPackage {
  id: number;
  dest: string;
  stateName: string;
  title: string;
  theme: 'Coastal' | 'Heritage' | 'Mountains' | 'Slow travel' | 'Culture & Wildlife';
  days: number;
  stay: StayType;
  transport: Exclude<TransportMode, 'No preference'>;
  interests: string[];
  summary: string;
  image: string;
  wikiTitle: string;
}

export interface WeatherInfo {
  temperatureC: number;
  windKmh: number;
  fetchedAt: string;
}

export interface SavedTripRecord {
  id: string;
  savedAt: string;
  trip: TripResult;
}
