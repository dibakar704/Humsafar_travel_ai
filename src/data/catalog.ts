import { INDIAN_STATES_CATALOG } from './indianStates.ts';
import type {
  CuratedPackage,
  CurrencyCode,
  IndiaRegion,
  StayType,
  TransportMode,
  TravelPace,
  TripParams,
} from '../types/trip.ts';

export interface FeaturedSpotlight {
  city: string;
  stateName: string;
  wikiTitle: string;
  image: string;
  label: string;
  subtitle: string;
  heading: string;
  desc: string;
}

export const FEATURED_SPOTLIGHTS: FeaturedSpotlight[] = [
  {
    city: 'Goa',
    stateName: 'Goa',
    wikiTitle: 'Goa',
    image: '/assets/aistudio/palolem-coast_37d5c14f.jpg',
    label: 'Palolem Beach, Goa',
    subtitle: 'West Coast · Beaches',
    heading: 'The coast is calling.',
    desc: 'Discover quiet coves, coastal fishing villages, and the heritage lanes of old Panaji.',
  },
  {
    city: 'Jaipur',
    stateName: 'Rajasthan',
    wikiTitle: 'Hawa Mahal',
    image: '/assets/aistudio/hawa-mahal_9e87d557.jpg',
    label: 'Hawa Mahal, Rajasthan',
    subtitle: 'Rajasthan · Palaces & Forts',
    heading: 'A city in rose.',
    desc: 'Step through sandstone palace gates and wander the craft bazaars of the Pink City.',
  },
  {
    city: 'Manali',
    stateName: 'Himachal Pradesh',
    wikiTitle: 'Manali, Himachal Pradesh',
    image: '/assets/aistudio/manali_a78b47a1.jpg',
    label: 'Manali, Himachal Pradesh',
    subtitle: 'Himachal · Himalayan Valleys',
    heading: 'Take the high road.',
    desc: 'Follow the Beas valley into cedar forests, hillside cafes, and snow-capped ridges.',
  },
  {
    city: 'Kerala',
    stateName: 'Kerala',
    wikiTitle: 'Kerala backwaters',
    image: '/assets/aistudio/hero_ba63b1b7.jpg',
    label: 'Alappuzha, Kerala',
    subtitle: 'Kerala · Backwaters',
    heading: 'Follow the backwaters.',
    desc: 'Trade city traffic for palm-lined canals, quiet lagoons, and waterside spice markets.',
  },
  {
    city: 'Shillong',
    stateName: 'Meghalaya',
    wikiTitle: 'Living root bridge',
    image: '/assets/aistudio/kerala_8c713ff1.jpg',
    label: 'Cherrapunji & Shillong, Meghalaya',
    subtitle: 'Northeast · Cloud Cascades',
    heading: 'Into the cloud hills.',
    desc: 'Walk living root bridges, kayak crystal-clear Umngot waters, and chase canyon waterfalls.',
  },
  {
    city: 'Leh',
    stateName: 'Ladakh',
    wikiTitle: 'Pangong Tso',
    image: '/assets/aistudio/solang-valley_aa8d1580.jpg',
    label: 'Leh & Pangong, Ladakh',
    subtitle: 'Ladakh · High Passes',
    heading: 'Above the clouds.',
    desc: 'Cross Himalayan passes to cobalt glacial lakes and centuries-old cliffside monasteries.',
  },
];

export const DESTINATIONS_META: Record<
  string,
  {
    state: string;
    city: string;
    region: IndiaRegion;
    category: string;
    summary: string;
    primaryInterest: string;
    wikiTitle: string;
  }
> = Object.fromEntries(
  INDIAN_STATES_CATALOG.map((entry) => [
    entry.city,
    {
      state: entry.state,
      city: entry.city,
      region: entry.region,
      category: entry.category,
      summary: entry.summary,
      primaryInterest: entry.primaryInterest,
      wikiTitle: entry.wikiTitle,
    },
  ])
);

export const ALL_INDIA_STATES = INDIAN_STATES_CATALOG.map((entry) => ({
  state: entry.state,
  city: entry.city,
  region: entry.region,
  category: entry.category,
  primaryInterest: entry.primaryInterest,
  summary: entry.summary,
  wikiTitle: entry.wikiTitle,
  fallbackImage: entry.localHeroImage || '/assets/aistudio/hero_ba63b1b7.jpg',
}));

export const EXTRA_CITIES = [
  'Udaipur',
  'Jodhpur',
  'Jaisalmer',
  'Shimla',
  'Dharamshala',
  'Agra',
  'Lucknow',
  'Munnar',
  'Kochi',
  'Hampi',
  'Mysuru',
  'Bengaluru',
  'Madurai',
  'Chennai',
  'Kaziranga',
  'Kalimpong',
  'Kolkata',
  'Nainital',
  'Mussoorie',
  'Ahmedabad',
  'Bhopal',
  'Mumbai',
];

export const INTERESTS_LIST = [
  'Beaches',
  'Nature',
  'Food',
  'History',
  'Adventure',
  'Culture',
  'Shopping',
  'Nightlife',
];

export const STAY_OPTIONS: StayType[] = [
  'Hostel',
  'Budget Hotel',
  'Standard Hotel',
  'Premium Hotel',
  'Resort',
];

export const TRANSPORT_OPTIONS: TransportMode[] = [
  'No preference',
  'Train',
  'Bus',
  'Car',
  'Flight',
];

export const PACE_OPTIONS: TravelPace[] = ['Relaxed', 'Balanced', 'Packed'];

export const CURRENCY_OPTIONS: CurrencyCode[] = ['INR', 'USD', 'EUR'];

export const CURATED_PACKAGES: CuratedPackage[] = [
  {
    id: 0,
    dest: 'Goa',
    stateName: 'Goa',
    title: 'Goa at low tide',
    theme: 'Coastal',
    days: 4,
    stay: 'Budget Hotel',
    transport: 'Train',
    interests: ['Beaches', 'Food'],
    summary: 'Long beach mornings, village lunches, and the historic lanes of Fontainhas.',
    image: '/assets/aistudio/goa_470e4f6a.jpg',
    wikiTitle: 'Goa',
  },
  {
    id: 1,
    dest: 'Jaipur',
    stateName: 'Rajasthan',
    title: 'Inside the Pink City',
    theme: 'Heritage',
    days: 3,
    stay: 'Standard Hotel',
    transport: 'Train',
    interests: ['History', 'Culture'],
    summary: 'Palace courtyards, block prints, and an evening walk through Johari Bazaar.',
    image: '/assets/aistudio/city-palace_83b7fcbf.jpg',
    wikiTitle: 'Hawa Mahal',
  },
  {
    id: 2,
    dest: 'Manali',
    stateName: 'Himachal Pradesh',
    title: 'Up in the pines',
    theme: 'Mountains',
    days: 5,
    stay: 'Budget Hotel',
    transport: 'Bus',
    interests: ['Adventure', 'Nature'],
    summary: 'Follow the Beas into cedar forests and the open alpine slopes of Solang.',
    image: '/assets/aistudio/solang-valley_aa8d1580.jpg',
    wikiTitle: 'Manali, Himachal Pradesh',
  },
  {
    id: 3,
    dest: 'Kerala',
    stateName: 'Kerala',
    title: 'Days on the backwaters',
    theme: 'Slow travel',
    days: 4,
    stay: 'Standard Hotel',
    transport: 'Train',
    interests: ['Nature', 'Food'],
    summary: 'Explore Alappuzha canals, historic lighthouse, and palm-shaded waterfronts.',
    image: '/assets/aistudio/kerala_8c713ff1.jpg',
    wikiTitle: 'Kerala backwaters',
  },
  {
    id: 4,
    dest: 'Leh',
    stateName: 'Ladakh',
    title: 'Monasteries & Pangong',
    theme: 'Mountains',
    days: 6,
    stay: 'Standard Hotel',
    transport: 'Flight',
    interests: ['Adventure', 'Culture'],
    summary: 'High-altitude stupas, Thiksey morning chants, and shimmering glacial lakes.',
    image: '/assets/aistudio/manali_a78b47a1.jpg',
    wikiTitle: 'Pangong Tso',
  },
  {
    id: 5,
    dest: 'Shillong',
    stateName: 'Meghalaya',
    title: 'Mists of Meghalaya',
    theme: 'Mountains',
    days: 5,
    stay: 'Standard Hotel',
    transport: 'Flight',
    interests: ['Adventure', 'Nature'],
    summary: 'Trek to living root bridges in Sohra and boat the clear Umngot river at Dawki.',
    image: '/assets/aistudio/kerala_8c713ff1.jpg',
    wikiTitle: 'Living root bridge',
  },
  {
    id: 6,
    dest: 'Gangtok',
    stateName: 'Sikkim',
    title: 'Sikkim highland loop',
    theme: 'Slow travel',
    days: 5,
    stay: 'Budget Hotel',
    transport: 'Train',
    interests: ['Nature', 'Culture'],
    summary: 'Monastery courtyards, glacial Tsomgo waters, and cozy MG Marg momo stalls.',
    image: '/assets/aistudio/hadimba-temple_d6a3dcf7.jpg',
    wikiTitle: 'Gangtok',
  },
  {
    id: 7,
    dest: 'Varanasi',
    stateName: 'Uttar Pradesh',
    title: 'Dawn on the Ganga',
    theme: 'Culture & Wildlife',
    days: 3,
    stay: 'Budget Hotel',
    transport: 'Train',
    interests: ['Culture', 'History', 'Food'],
    summary: 'Sunrise boat rides past ancient ghats, Sarnath stupas, and Banarasi chaat.',
    image: '/assets/aistudio/amber-fort_dda54dd3.jpg',
    wikiTitle: 'Varanasi',
  },
  {
    id: 8,
    dest: 'Coorg',
    stateName: 'Karnataka',
    title: 'Coffee trails of Kodagu',
    theme: 'Slow travel',
    days: 4,
    stay: 'Resort',
    transport: 'Car',
    interests: ['Nature', 'Food'],
    summary: 'Rain-washed spice estates, Abbey Falls mist, and Golden Temple at Bylakuppe.',
    image: '/assets/aistudio/kerala_8c713ff1.jpg',
    wikiTitle: 'Kodagu district',
  },
  {
    id: 9,
    dest: 'Port Blair',
    stateName: 'Andaman & Nicobar',
    title: 'Coral reefs of Andaman',
    theme: 'Coastal',
    days: 5,
    stay: 'Standard Hotel',
    transport: 'Flight',
    interests: ['Beaches', 'Adventure'],
    summary: 'Radhanagar sunsets, reef snorkeling on Havelock, and historic Ross Island.',
    image: '/assets/aistudio/palolem-beach_8ba2d245.jpg',
    wikiTitle: 'Radhanagar Beach',
  },
  {
    id: 10,
    dest: 'Kutch',
    stateName: 'Gujarat',
    title: 'Moonlight on White Rann',
    theme: 'Heritage',
    days: 4,
    stay: 'Standard Hotel',
    transport: 'Train',
    interests: ['Culture', 'Shopping'],
    summary: 'Salt-flat horizons, Bhujodi weaving studios, and heritage palaces of Bhuj.',
    image: '/assets/aistudio/jal-mahal-waterfront_f46ddd09.jpg',
    wikiTitle: 'Rann of Kutch',
  },
  {
    id: 11,
    dest: 'Guwahati',
    stateName: 'Assam',
    title: 'Brahmaputra & Wildlife',
    theme: 'Culture & Wildlife',
    days: 4,
    stay: 'Standard Hotel',
    transport: 'Flight',
    interests: ['Nature', 'Adventure'],
    summary: 'Rhino grasslands, Brahmaputra island ferries, and Assamese silk bazaars.',
    image: '/assets/aistudio/hero_ba63b1b7.jpg',
    wikiTitle: 'Kaziranga National Park',
  },
];

export function createFreshTripParams(): TripParams {
  return {
    origin: 'Mumbai',
    dest: 'Goa',
    days: 3,
    start: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    travelers: 2,
    budget: 25000,
    currency: 'INR',
    transport: 'No preference',
    stay: 'Budget Hotel',
    pace: 'Balanced',
    interests: ['Beaches', 'Food', 'Nature', 'Adventure'],
    notes: '',
  };
}

export function formatTripMoney(
  amountInInr: number,
  currency: CurrencyCode,
  rate: number
): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amountInInr * rate);
}
