import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  type AttractionTuple,
  INDIAN_STATES_CATALOG,
  ORIGIN_HUBS,
} from '../data/indianStates.ts';
import { ATTRACTION_PHOTOS, DESTINATION_IMAGES } from '../data/photos.ts';
import type {
  AccommodationOffer,
  BudgetSummary,
  CurrencyCode,
  DayPlan,
  PhotoEntry,
  PricingMeta,
  StayType,
  TransportMode,
  TransportOffer,
  TravelPace,
  TripParams,
  TripResult,
} from '../types/trip.ts';
import {
  fetchLiveFxRates,
  fetchLiveMarketPrices,
  fetchWikipediaImages,
  prefetchBatchExploreMarketQuotes,
  type LiveMarketQuote,
} from './liveServices.ts';

interface CatalogCity {
  stateName: string;
  canonicalDest: string;
  wikiTitle: string;
  localHeroImage?: string;
  focus?: string[];
  base: number;
  center: [number, number];
  hub: [string, number, number];
  areas: AttractionTuple[][];
  external?: boolean;
}

const catalog: Record<string, CatalogCity> = {};
const aliasToCanonical = new Map<string, string>();

for (const entry of INDIAN_STATES_CATALOG) {
  const cityEntry: CatalogCity = {
    stateName: entry.state,
    canonicalDest: entry.city,
    wikiTitle: entry.wikiTitle,
    localHeroImage: entry.localHeroImage,
    focus: [entry.primaryInterest, 'Culture', 'Nature', 'Food'],
    base: entry.base,
    center: entry.center,
    hub: entry.hub,
    areas: entry.areas,
  };
  catalog[entry.city] = cityEntry;
  aliasToCanonical.set(entry.city.toLowerCase(), entry.city);
  aliasToCanonical.set(entry.state.toLowerCase(), entry.city);
  for (const alias of entry.aliases || []) {
    if (!aliasToCanonical.has(alias.toLowerCase())) {
      aliasToCanonical.set(alias.toLowerCase(), entry.city);
    }
  }
}

const extraStandaloneCities: Record<
  string,
  {
    state: string;
    wikiTitle: string;
    base: number;
    center: [number, number];
    stops: AttractionTuple[];
  }
> = {
  Udaipur: {
    state: 'Rajasthan',
    wikiTitle: 'City Palace, Udaipur',
    base: 1750,
    center: [24.577, 73.682],
    stops: [
      ['City Palace Udaipur', 24.577, 73.683, 'History', 'City Palace, Udaipur'],
      ['Lake Pichola Boat Ride', 24.572, 73.679, 'Nature', 'Lake Pichola'],
      ['Jagdish Temple', 24.58, 73.684, 'Culture', 'Jagdish Temple, Udaipur'],
      ['Saheliyon ki Bari', 24.612, 73.686, 'Nature', 'Saheliyon-ki-Bari'],
      ['Bagore Ki Haveli', 24.579, 73.681, 'Culture', 'Bagore Ki Haveli'],
      ['Sajjangarh Monsoon Palace', 24.593, 73.638, 'History', 'Monsoon Palace'],
    ],
  },
  Jodhpur: {
    state: 'Rajasthan',
    wikiTitle: 'Mehrangarh',
    base: 1150,
    center: [26.2389, 73.0243],
    stops: [
      ['Mehrangarh Fort', 26.298, 73.018, 'History', 'Mehrangarh'],
      ['Jaswant Thada', 26.304, 73.025, 'History', 'Jaswant Thada'],
      ['Clock Tower Sardar Market', 26.295, 73.024, 'Shopping', 'Ghanta Ghar (Jodhpur)'],
      ['Umaid Bhawan Palace Museum', 26.281, 73.047, 'History', 'Umaid Bhawan Palace'],
      ['Toorji Ka Jhalra Stepwell', 26.296, 73.022, 'Culture', 'Jodhpur'],
      ['Mandore Gardens', 26.352, 73.035, 'Nature', 'Mandore'],
    ],
  },
  Jaisalmer: {
    state: 'Rajasthan',
    wikiTitle: 'Jaisalmer Fort',
    base: 1400,
    center: [26.9157, 70.9083],
    stops: [
      ['Jaisalmer Fort (Sonar Quila)', 26.912, 70.912, 'History', 'Jaisalmer Fort'],
      ['Patwon Ki Haveli', 26.916, 70.914, 'Culture', 'Patwon Ki Haveli'],
      ['Gadisar Lake', 26.906, 70.922, 'Nature', 'Gadisar Lake'],
      ['Sam Sand Dunes Safari', 26.828, 70.517, 'Adventure', 'Thar Desert'],
      ['Bada Bagh', 26.956, 70.888, 'History', 'Bada Bagh'],
      ['Sadar Bazaar', 26.914, 70.91, 'Shopping', 'Jaisalmer'],
    ],
  },
  Agra: {
    state: 'Uttar Pradesh',
    wikiTitle: 'Taj Mahal',
    base: 1300,
    center: [27.177, 78.02],
    stops: [
      ['Taj Mahal', 27.175, 78.042, 'History', 'Taj Mahal'],
      ['Agra Fort', 27.18, 78.021, 'History', 'Agra Fort'],
      ['Mehtab Bagh', 27.181, 78.041, 'Nature', 'Mehtab Bagh'],
      ['Itmad-ud-Daulah', 27.193, 78.03, 'Culture', "Tomb of I'timad-ud-Daulah"],
      ['Fatehpur Sikri', 27.094, 77.668, 'History', 'Fatehpur Sikri'],
      ['Sadar Bazaar Food Street', 27.16, 78.011, 'Food', 'Agra'],
    ],
  },
  Lucknow: {
    state: 'Uttar Pradesh',
    wikiTitle: 'Bara Imambara',
    base: 1050,
    center: [26.8467, 80.9462],
    stops: [
      ['Bara Imambara & Bhool Bhulaiya', 26.869, 80.912, 'History', 'Bara Imambara'],
      ['Rumi Darwaza', 26.871, 80.911, 'History', 'Rumi Darwaza'],
      ['Chowk Tunday Kababi Lane', 26.864, 80.909, 'Food', 'Chowk, Lucknow'],
      ['British Residency Ruins', 26.861, 80.927, 'History', 'The Residency, Lucknow'],
      ['Hazratganj Promenade', 26.85, 80.946, 'Shopping', 'Hazratganj'],
      ['Janeshwar Mishra Park', 26.835, 80.994, 'Nature', 'Janeshwar Mishra Park'],
    ],
  },
  Kochi: {
    state: 'Kerala',
    wikiTitle: 'Fort Kochi',
    base: 1250,
    center: [9.966, 76.243],
    stops: [
      ['Fort Kochi Beach & Fishing Nets', 9.965, 76.237, 'Beaches', 'Fort Kochi'],
      ['St Francis Church', 9.966, 76.242, 'History', 'St. Francis Church, Kochi'],
      ['Mattancherry Dutch Palace', 9.958, 76.26, 'Culture', 'Mattancherry Palace'],
      ['Jew Town Spice Market', 9.957, 76.259, 'Shopping', 'Jew Town'],
      ['Marine Drive Boat Jetty', 9.979, 76.275, 'Nature', 'Marine Drive, Kochi'],
      ['Kathakali Cultural Centre', 9.965, 76.241, 'Culture', 'Kathakali'],
    ],
  },
  Munnar: {
    state: 'Kerala',
    wikiTitle: 'Munnar',
    base: 1550,
    center: [10.0889, 77.0595],
    stops: [
      ['Eravikulam National Park', 10.199, 77.062, 'Nature', 'Eravikulam National Park'],
      ['Mattupetty Dam Boating', 10.106, 77.124, 'Nature', 'Mattupetty Dam'],
      ['Tea Museum Munnar', 10.098, 77.051, 'Culture', 'Munnar'],
      ['Top Station Viewpoint', 10.125, 77.245, 'Adventure', 'Top Station'],
      ['Attukad Waterfalls', 10.049, 77.043, 'Nature', 'Munnar'],
      ['Munnar Spice Bazaar', 10.088, 77.06, 'Shopping', 'Munnar'],
    ],
  },
  Hampi: {
    state: 'Karnataka',
    wikiTitle: 'Hampi',
    base: 950,
    center: [15.335, 76.46],
    stops: [
      ['Virupaksha Temple', 15.335, 76.459, 'Culture', 'Virupaksha Temple, Hampi'],
      ['Hemakuta Hill Sunset', 15.332, 76.459, 'Nature', 'Hampi'],
      ['Vijaya Vittala Temple', 15.343, 76.475, 'History', 'Vittala Temple'],
      ['Lotus Mahal & Zenana', 15.32, 76.471, 'History', 'Lotus Mahal'],
      ['Matanga Hill Sunrise Trek', 15.334, 76.465, 'Adventure', 'Hampi'],
      ['Tungabhadra Coracle Ride', 15.338, 76.458, 'Adventure', 'Tungabhadra River'],
    ],
  },
  Mysuru: {
    state: 'Karnataka',
    wikiTitle: 'Mysore Palace',
    base: 1150,
    center: [12.2958, 76.6394],
    stops: [
      ['Mysore Palace', 12.3052, 76.6552, 'History', 'Mysore Palace'],
      ['Chamundi Hill Temple', 12.2724, 76.6708, 'Culture', 'Chamundeshwari Temple'],
      ['Brindavan Gardens', 12.4217, 76.5728, 'Nature', 'Brindavan Gardens'],
      ['Devaraja Market', 12.3106, 76.6512, 'Shopping', 'Devaraja Market'],
      ['St. Philomena’s Cathedral', 12.321, 76.658, 'Culture', "St. Philomena's Cathedral, Mysore"],
      ['Karanji Lake Aviary', 12.302, 76.673, 'Nature', 'Karanji Lake'],
    ],
  },
  Bengaluru: {
    state: 'Karnataka',
    wikiTitle: 'Cubbon Park',
    base: 1850,
    center: [12.9716, 77.5946],
    stops: [
      ['Lalbagh Botanical Garden', 12.9507, 77.5848, 'Nature', 'Lal Bagh'],
      ['Bangalore Palace', 12.9988, 77.5921, 'History', 'Bangalore Palace'],
      ['Cubbon Park & Vidhana Soudha', 12.9764, 77.5929, 'Nature', 'Cubbon Park'],
      ['VV Puram Food Street', 12.948, 77.575, 'Food', 'Bengaluru'],
      ['Commercial Street', 12.982, 77.608, 'Shopping', 'Commercial Street, Bangalore'],
      ['ISKCON Temple Bengaluru', 13.0098, 77.5511, 'Culture', 'ISKCON Temple Bangalore'],
    ],
  },
  Shimla: {
    state: 'Himachal Pradesh',
    wikiTitle: 'Shimla',
    base: 1450,
    center: [31.1048, 77.1734],
    stops: [
      ['The Ridge & Christ Church', 31.1049, 77.1753, 'Culture', 'Christ Church, Shimla'],
      ['Jakhoo Temple & Hilltop', 31.1008, 77.1844, 'Nature', 'Jakhoo Temple'],
      ['Mall Road & Lakkar Bazaar', 31.1041, 77.172, 'Shopping', 'Mall Road, Shimla'],
      ['Viceregal Lodge (IIAS)', 31.1037, 77.1419, 'History', 'Rashtrapati Niwas'],
      ['Kufri Himalayan Ridge', 31.0979, 77.2678, 'Adventure', 'Kufri, India'],
      ['Chadwick Falls Trail', 31.113, 77.144, 'Nature', 'Shimla'],
    ],
  },
  Dharamshala: {
    state: 'Himachal Pradesh',
    wikiTitle: 'McLeod Ganj',
    base: 1200,
    center: [32.219, 76.3234],
    stops: [
      ['Tsuglagkhang Dalai Lama Temple', 32.233, 76.325, 'Culture', 'McLeod Ganj'],
      ['Bhagsu Waterfall', 32.249, 76.337, 'Nature', 'McLeod Ganj'],
      ['Triund Ridge Trek', 32.297, 76.349, 'Adventure', 'Triund'],
      ['HPCA Cricket Stadium', 32.197, 76.325, 'Culture', 'Himachal Pradesh Cricket Association Stadium'],
      ['Norbulingka Tibetan Institute', 32.176, 76.373, 'Culture', 'Norbulingka Institute'],
      ['McLeod Ganj Tibetan Market', 32.242, 76.321, 'Food', 'McLeod Ganj'],
    ],
  },
  Nainital: {
    state: 'Uttarakhand',
    wikiTitle: 'Nainital Lake',
    base: 1350,
    center: [29.3919, 79.4542],
    stops: [
      ['Naini Lake Boating', 29.385, 79.459, 'Nature', 'Nainital Lake'],
      ['Naina Devi Temple', 29.392, 79.455, 'Culture', 'Naina Devi Temple'],
      ['Snow View Ropeway', 29.396, 79.461, 'Adventure', 'Nainital'],
      ['Tiffin Top (Dorothy’s Seat)', 29.383, 79.442, 'Adventure', 'Nainital'],
      ['Tibetan Market & Mall Road', 29.387, 79.459, 'Shopping', 'Nainital'],
      ['Eco Cave Gardens', 29.387, 79.449, 'Nature', 'Nainital'],
    ],
  },
  Mussoorie: {
    state: 'Uttarakhand',
    wikiTitle: 'Mussoorie',
    base: 1500,
    center: [30.4598, 78.0644],
    stops: [
      ['Kempty Falls', 30.487, 78.037, 'Nature', 'Kempty Falls'],
      ['Gun Hill Ropeway', 30.457, 78.075, 'Adventure', 'Mussoorie'],
      ['Landour Bakehouse & Char Dukan', 30.463, 78.101, 'Food', 'Landour'],
      ['Camel’s Back Road Walk', 30.461, 78.071, 'Nature', 'Mussoorie'],
      ['Lal Tibba Scenic Point', 30.465, 78.105, 'Nature', 'Landour'],
      ['Company Garden', 30.461, 78.053, 'Nature', 'Mussoorie'],
    ],
  },
  Madurai: {
    state: 'Tamil Nadu',
    wikiTitle: 'Meenakshi Temple',
    base: 1050,
    center: [9.9252, 78.1198],
    stops: [
      ['Meenakshi Amman Temple', 9.9195, 78.1193, 'Culture', 'Meenakshi Temple'],
      ['Thirumalai Nayakkar Palace', 9.9151, 78.1238, 'History', 'Thirumalai Nayakkar Mahal'],
      ['Gandhi Memorial Museum', 9.9299, 78.1384, 'History', 'Gandhi Memorial Museum, Madurai'],
      ['Puthu Mandapam Bazaar', 9.919, 78.121, 'Shopping', 'Madurai'],
      ['Vandiyur Mariamman Teppakulam', 9.911, 78.148, 'Culture', 'Vandiyur Mariamman Teppakulam'],
      ['Jigarthanda & Street Food Walk', 9.918, 78.124, 'Food', 'Madurai'],
    ],
  },
  Chennai: {
    state: 'Tamil Nadu',
    wikiTitle: 'Marina Beach',
    base: 1650,
    center: [13.0827, 80.2707],
    stops: [
      ['Marina Beach Promenade', 13.05, 80.2824, 'Beaches', 'Marina Beach'],
      ['Kapaleeshwarar Temple Mylapore', 13.0338, 80.2699, 'Culture', 'Kapaleeshwarar Temple'],
      ['Fort St. George Museum', 13.0796, 80.287, 'History', 'Fort St. George, India'],
      ['Santhome Cathedral Basilica', 13.0334, 80.2775, 'History', 'San Thome Church'],
      ['Dakshinachitra Heritage Village', 12.823, 80.244, 'Culture', 'Dakshinachitra'],
      ['T. Nagar & Mylapore Filter Coffee', 13.039, 80.266, 'Food', 'Chennai'],
    ],
  },
  Kaziranga: {
    state: 'Assam',
    wikiTitle: 'Kaziranga National Park',
    base: 1550,
    center: [26.5775, 93.1711],
    stops: [
      ['Central Range Jeep Safari (Kohora)', 26.647, 93.361, 'Adventure', 'Kaziranga National Park'],
      ['Western Range Safari (Bagori)', 26.627, 93.266, 'Nature', 'Kaziranga National Park'],
      ['Kaziranga National Orchid Park', 26.588, 93.347, 'Nature', 'Kaziranga National Park'],
      ['Hathikuli Organic Tea Estate', 26.6, 93.41, 'Food', 'Kaziranga National Park'],
      ['Kakochang Waterfall Trek', 26.54, 93.53, 'Adventure', 'Kaziranga National Park'],
      ['Kohora Craft Emporium', 26.592, 93.356, 'Shopping', 'Kaziranga National Park'],
    ],
  },
  Kalimpong: {
    state: 'West Bengal',
    wikiTitle: 'Kalimpong',
    base: 1150,
    center: [27.0594, 88.4695],
    stops: [
      ['Deolo Hill & Paragliding Ridge', 27.088, 88.496, 'Adventure', 'Deolo Hill'],
      ['Zang Dhok Palri Monastery', 27.043, 88.462, 'Culture', 'Zang Dhok Palri Phodang'],
      ['Morgan House Heritage Walk', 27.046, 88.46, 'History', 'Morgan House, Kalimpong'],
      ['Pine View Cactus Nursery', 27.053, 88.458, 'Nature', 'Kalimpong'],
      ['Dr. Graham’s Homes Chapel', 27.081, 88.481, 'History', "Dr. Graham's Homes"],
      ['Haat Bazaar Cheese & Momos', 27.061, 88.469, 'Food', 'Kalimpong'],
    ],
  },
  Kolkata: {
    state: 'West Bengal',
    wikiTitle: 'Victoria Memorial, Kolkata',
    base: 1550,
    center: [22.5726, 88.3639],
    stops: [
      ['Victoria Memorial Hall', 22.5448, 88.3426, 'History', 'Victoria Memorial, Kolkata'],
      ['Howrah Bridge & Mallick Ghat', 22.5851, 88.3468, 'Culture', 'Howrah Bridge'],
      ['Dakshineswar Kali Temple', 22.6551, 88.3578, 'Culture', 'Dakshineswar Kali Temple'],
      ['Indian Museum', 22.5579, 88.3511, 'History', 'Indian Museum'],
      ['Park Street & Flurys Heritage', 22.5535, 88.3516, 'Food', 'Park Street, Kolkata'],
      ['College Street Book Market', 22.5754, 88.3635, 'Shopping', 'College Street (Kolkata)'],
    ],
  },
  Ahmedabad: {
    state: 'Gujarat',
    wikiTitle: 'Sabarmati Ashram',
    base: 1400,
    center: [23.0225, 72.5714],
    stops: [
      ['Sabarmati Ashram', 23.0609, 72.5804, 'History', 'Sabarmati Ashram'],
      ['Adalaj Stepwell (Ni Vav)', 23.1667, 72.5801, 'History', 'Adalaj Stepwell'],
      ['Sabarmati Riverfront Walk', 23.025, 72.576, 'Nature', 'Sabarmati Riverfront'],
      ['Sidi Saiyyed Mosque', 23.0273, 72.5813, 'Culture', 'Sidi Saiyyed Mosque'],
      ['Manek Chowk Night Food Market', 23.0235, 72.5892, 'Food', 'Manek Chowk'],
      ['Calico Museum of Textiles', 23.057, 72.591, 'Culture', 'Calico Museum of Textiles'],
    ],
  },
  Bhopal: {
    state: 'Madhya Pradesh',
    wikiTitle: 'Upper Lake (Bhopal)',
    base: 1100,
    center: [23.2599, 77.4126],
    stops: [
      ['Upper Lake (Bhojtal) Boat Club', 23.249, 77.374, 'Nature', 'Bhojtal'],
      ['Bhimbetka Rock Shelters', 22.9372, 77.6125, 'History', 'Bhimbetka rock shelters'],
      ['Sanchi Stupa', 23.4793, 77.7397, 'History', 'Sanchi'],
      ['Bharat Bhavan Arts Complex', 23.247, 77.388, 'Culture', 'Bharat Bhavan'],
      ['Van Vihar National Park', 23.231, 77.367, 'Nature', 'Van Vihar National Park'],
      ['Chatori Gali Street Food', 23.259, 77.403, 'Food', 'Bhopal'],
    ],
  },
  Mumbai: {
    state: 'Maharashtra',
    wikiTitle: 'Gateway of India',
    base: 2150,
    center: [19.076, 72.8777],
    stops: [
      ['Gateway of India & Colaba', 18.922, 72.8347, 'History', 'Gateway of India'],
      ['Elephanta Caves Ferry', 18.9633, 72.9315, 'History', 'Elephanta Caves'],
      ['Marine Drive Promenade', 18.9432, 72.8235, 'Beaches', 'Marine Drive, Mumbai'],
      ['Kala Ghoda Art Precinct', 18.928, 72.832, 'Culture', 'Kala Ghoda'],
      ['Chhatrapati Shivaji Terminus', 18.9398, 72.8355, 'History', 'Chhatrapati Shivaji Maharaj Terminus'],
      ['Juhu Chowpatty & Bandra Bandstand', 19.0988, 72.8264, 'Food', 'Juhu'],
    ],
  },
};

for (const [name, info] of Object.entries(extraStandaloneCities)) {
  catalog[name] = {
    stateName: info.state,
    canonicalDest: name,
    wikiTitle: info.wikiTitle,
    base: info.base,
    center: info.center,
    hub: [`${name} city centre`, info.center[0], info.center[1]],
    areas: [info.stops.slice(0, 3), info.stops.slice(3)],
  };
  aliasToCanonical.set(name.toLowerCase(), name);
}

const stays: StayType[] = [
  'Hostel',
  'Budget Hotel',
  'Standard Hotel',
  'Premium Hotel',
  'Resort',
];

const validPaces: TravelPace[] = ['Relaxed', 'Balanced', 'Packed'];
const validTransports: TransportMode[] = [
  'Train',
  'Bus',
  'Car',
  'Flight',
  'No preference',
];
const validInterests = [
  'Beaches',
  'Nature',
  'Food',
  'History',
  'Adventure',
  'Culture',
  'Shopping',
  'Nightlife',
];

const validCurrencies: CurrencyCode[] = ['INR', 'USD', 'EUR'];
const locationPattern = /^[\p{L}\p{M}\d .,'’&-]{2,80}$/u;
const cachedCities = new Map<string, CatalogCity>();

function distance(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) *
      Math.cos(b[0] * rad) *
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function getAllowedModes(c: CatalogCity): Array<Exclude<TransportMode, 'No preference'>> {
  if (c.stateName === 'Andaman & Nicobar') return ['Flight'];
  if (
    c.canonicalDest === 'Manali' ||
    c.canonicalDest === 'Shillong' ||
    c.canonicalDest === 'Tawang' ||
    c.canonicalDest === 'Gangtok'
  ) {
    return ['Bus', 'Car', 'Flight'];
  }
  return ['Train', 'Bus', 'Flight', 'Car'];
}

function transport(
  p: TripParams,
  c: CatalogCity,
  origin: [number, number],
  liveQuote: LiveMarketQuote | null
): { offers: TransportOffer[]; pick: TransportOffer } {
  const modes = getAllowedModes(c);
  const km = origin ? Math.max(80, distance(origin, c.center)) : 650;
  const modeSpec: Record<
    Exclude<TransportMode, 'No preference'>,
    [number, number, number, number]
  > = {
    Train: [1.5, 450, 55, 2],
    Bus: [2.1, 550, 47, 1],
    Flight: [5.6, 3600, 600, 3],
    Car: [13, 1000, 45, 1],
  };

  const offers: TransportOffer[] = modes.map((mode) => {
    const live = liveQuote?.transport[mode];
    if (live) {
      const units =
        mode === 'Car' ? Math.ceil(p.travelers / 4) : p.travelers;
      const baseRoundTrip =
        mode === 'Car'
          ? live.perPersonRoundTripInr * units
          : live.perPersonRoundTripInr * units;
      return {
        mode,
        cost: Math.round(baseRoundTrip),
        hours: live.hoursOneWay,
        sourceNote: live.note,
      };
    }

    const [rate, min, speed, buffer] = modeSpec[mode];
    const units = mode === 'Car' ? Math.ceil(p.travelers / 4) : p.travelers;
    return {
      mode,
      cost: Math.round(Math.max(min, km * rate) * 2 * units),
      hours: Math.ceil(km / speed + buffer),
    };
  });

  const cheapest = [...offers].sort((a, b) => a.cost - b.cost)[0];
  return {
    offers,
    pick:
      p.transport === 'No preference'
        ? cheapest
        : offers.find((o) => o.mode === p.transport) || cheapest,
  };
}

function accommodation(
  p: TripParams,
  c: CatalogCity,
  liveQuote: LiveMarketQuote | null
): { offers: AccommodationOffer[]; pick: AccommodationOffer } {
  const multipliers = [0.55, 1.05, 1.75, 3.05, 4.4];
  const offers: AccommodationOffer[] = stays.map((type, i) => {
    const rate = liveQuote?.stays[type] ?? Math.round(c.base * multipliers[i]);
    const rooms = type === 'Hostel' ? p.travelers : Math.ceil(p.travelers / 2);
    return {
      type,
      name: `${c.canonicalDest} ${type.toLowerCase()} area`,
      rate,
      cost: rate * Math.max(1, p.days - 1) * rooms,
      coords: [c.center[0] + i * 0.002, c.center[1] - i * 0.002],
    };
  });
  return {
    offers,
    pick: offers.find((o) => o.type === p.stay) || offers[1],
  };
}

function hashText(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatClock(totalMinutes: number): string {
  const clamped = Math.max(360, Math.min(1260, Math.round(totalMinutes / 5) * 5));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function estimateStopMetrics(
  name: string,
  category: string,
  slotIdx: number,
  dayIdx: number,
  cityName: string,
  cityBase: number,
  pace: TravelPace,
  economy: boolean | undefined,
  travelers: number,
  baseEntryPerPerson: number
): { time: string; minutes: number; cost: number } {
  const lower = name.toLowerCase();
  const h = hashText(`${cityName}|${name}|${category}`);
  const cityTier = Math.max(0.8, Math.min(1.35, cityBase / 1300));
  const marketScale = Math.max(0.75, Math.min(1.45, baseEntryPerPerson / 170));

  let baseMinutes = 85;
  let perPersonCost = 110;

  if (/gondola|ropeway|paragliding|rafting/.test(lower)) {
    baseMinutes = 135;
    perPersonCost = 780 + (h % 7) * 45;
  } else if (/safari|national park|sanctuary/.test(lower)) {
    baseMinutes = 165;
    perPersonCost = 520 + (h % 9) * 35;
  } else if (/coracle|boat|ferry|snorkeling|trek|camp/.test(lower)) {
    baseMinutes = 130;
    perPersonCost = 340 + (h % 8) * 30;
  } else if (/taj mahal/.test(lower)) {
    baseMinutes = 130;
    perPersonCost = 250;
  } else if (/palace|mahal/.test(lower)) {
    baseMinutes = 115;
    perPersonCost = 210 + (h % 9) * 20;
  } else if (/fort|imambara|stupa|jail/.test(lower)) {
    baseMinutes = 110;
    perPersonCost = 140 + (h % 8) * 20;
  } else if (/museum|monument|ruins|stepwell|padmaja|aquarium|zoo/.test(lower)) {
    baseMinutes = 95;
    perPersonCost = 90 + (h % 7) * 15;
  } else if (/beach|coast|cove|promenade/.test(lower)) {
    baseMinutes = 115;
    perPersonCost = 0;
  } else if (/waterfall|falls|canyon|valley|pass/.test(lower)) {
    baseMinutes = 100;
    perPersonCost = 40 + (h % 6) * 15;
  } else if (/lake|river|garden|bagh|park|cave/.test(lower)) {
    baseMinutes = 90;
    perPersonCost = 55 + (h % 8) * 15;
  } else if (/food|street|chowk|kitchen|estate|bakehouse|tea/.test(lower) || category === 'Food') {
    baseMinutes = 75;
    perPersonCost = 190 + (h % 9) * 20;
  } else if (/market|bazaar|haat|mall road|chowpatty|ghat/.test(lower) || category === 'Shopping') {
    baseMinutes = 70;
    perPersonCost = 0;
  } else if (/monastery|temple|cathedral|church|mosque|ashram|shrine|pagoda/.test(lower)) {
    baseMinutes = 65;
    perPersonCost = /monastery|museum/.test(lower) ? 30 + (h % 4) * 10 : 0;
  } else if (/viewpoint|hill|seat|ridge|point/.test(lower)) {
    baseMinutes = 60;
    perPersonCost = 25 + (h % 5) * 10;
  }

  const paceFactor = pace === 'Relaxed' ? 1.18 : pace === 'Packed' ? 0.86 : 1;
  const jitterMin = ((h % 7) - 3) * 5; // -15 to +15 min natural variation
  const minutes = Math.max(
    45,
    Math.min(210, Math.round((baseMinutes * paceFactor + jitterMin) / 5) * 5)
  );

  let startMinutes = 540; // 09:00
  if (slotIdx === 0) {
    const baseMorning = /sunrise|ghat|safari|trek|tiger hill/.test(lower)
      ? 405 // 06:45
      : /temple|beach/.test(lower)
      ? 495 // 08:15
      : /fort|palace|museum/.test(lower)
      ? 555 // 09:15
      : 530; // 08:50
    startMinutes = baseMorning + ((h + dayIdx * 11) % 6) * 10;
  } else if (slotIdx === 1) {
    startMinutes = 815 + ((h + dayIdx * 13) % 7) * 10; // 13:35 - 14:35
  } else {
    const baseEve = /sunset|beach|market|bazaar|ghat|food|chowk/.test(lower)
      ? 990 // 16:30
      : 965; // 16:05
    startMinutes = baseEve + ((h + dayIdx * 7) % 6) * 10;
  }

  const rawPerPerson =
    perPersonCost === 0
      ? 0
      : perPersonCost * cityTier * (0.85 + (marketScale - 0.75) * 0.45) * (economy ? 0.7 : 1);

  const cost =
    rawPerPerson === 0
      ? 0
      : Math.max(20, Math.round((rawPerPerson * travelers) / 10) * 10);

  return { time: formatClock(startMinutes), minutes, cost };
}

function sightseeing(
  p: TripParams,
  c: CatalogCity,
  liveQuote: LiveMarketQuote | null
): DayPlan[] {
  const areas = c.areas
    .map((group) =>
      group.filter(
        (a) => !p.excluded?.includes(a[3]) && !p.omit?.includes(a[0])
      )
    )
    .sort(
      (a, b) =>
        b.filter((x) => p.interests.includes(x[3])).length -
        a.filter((x) => p.interests.includes(x[3])).length
    );

  const cityScale = Math.max(0.85, Math.min(1.25, c.base / 1300));
  const baseMealPerPerson =
    liveQuote?.dailyMealsPerPersonInr ?? Math.round(580 * cityScale);
  const baseLocalPerPerson =
    liveQuote?.dailyLocalTransitPerPersonInr ?? Math.round(260 * cityScale);
  const baseEntryPerPerson =
    liveQuote?.attractionEntryPerPersonInr ?? Math.round(160 * cityScale);

  return Array.from({ length: p.days }, (_, i) => {
    const group = areas[i % areas.length] || [];
    const options = [...group].sort(
      (a, b) =>
        10 *
          (Number((p.include || []).includes(b[0])) -
            Number((p.include || []).includes(a[0]))) +
        Number(p.interests.includes(b[3])) -
        Number(p.interests.includes(a[3]))
    );
    const count = p.pace === 'Relaxed' ? 1 : p.pace === 'Packed' ? 3 : 2;
    const batch = Math.floor(i / Math.max(1, areas.length));
    const visits = options
      .slice(batch * count, (batch + 1) * count)
      .map((a, j) => {
        const metrics = estimateStopMetrics(
          a[0],
          a[3],
          j,
          i,
          c.canonicalDest,
          c.base,
          p.pace,
          p.economy,
          p.travelers,
          baseEntryPerPerson
        );
        return {
          name: a[0],
          coords: [a[1], a[2]] as [number, number],
          category: a[3],
          time: metrics.time,
          minutes: metrics.minutes,
          cost: metrics.cost,
        };
      });

    return {
      day: i + 1,
      visits,
      meals:
        Math.round(baseMealPerPerson * (p.economy ? 0.65 : 1)) * p.travelers,
      local:
        Math.round(baseLocalPerPerson * (p.economy ? 0.6 : 1)) * p.travelers,
    };
  });
}

function budget(
  p: TripParams,
  t: { pick: TransportOffer },
  h: { pick: AccommodationOffer },
  d: DayPlan[]
): BudgetSummary {
  const parts: Record<string, number> = {
    Transportation: t.pick.cost,
    Accommodation: h.pick.cost,
    Food: d.reduce((s, x) => s + x.meals, 0),
    'Local transport': d.reduce((s, x) => s + x.local, 0),
    Activities: d.flatMap((x) => x.visits).reduce((s, x) => s + x.cost, 0),
    Miscellaneous: 120 * p.travelers * p.days,
  };
  return {
    parts,
    total: Object.values(parts).reduce((a, b) => a + b, 0),
  };
}

function modify(p: TripParams, message: string): void {
  const words: Record<string, string> = {
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
    ten: '10',
  };
  const q = message
    .toLowerCase()
    .replace(/,/g, '')
    .replace(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g,
      (w) => words[w]
    );

  let handled = false;
  function set<K extends keyof TripParams>(k: K, v: TripParams[K]) {
    p[k] = v;
    handled = true;
  }

  if (/cheap|save money|lower.*cost|reduce.*(cost|expense)/.test(q)) {
    set('economy', true);
    if (!/keep.*(hotel|stay)/.test(q)) set('stay', 'Hostel');
    if (!/keep.*(transport|flight|train|bus)/.test(q))
      set('transport', 'No preference');
  }

  const duration = q.match(
    /(\d+)[ -]*(?:more |extra |additional |fewer )?days?\b/
  );
  if (duration) {
    let days = +duration[1];
    const relative =
      /\b(add|extend|extra|more|shorten|remove|cut|fewer)\b/.test(q) &&
      !/(extend|increase|reduce|shorten).*\bto\b/.test(q);
    if (relative) {
      days = p.days + (/shorten|remove|cut|fewer/.test(q) ? -days : days);
    }
    set('days', days);
  } else if (/(another|extra|more|add a) day/.test(q)) {
    set('days', p.days + 1);
  }

  const group = q.match(
    /(\d+)\s*(travell?ers?|people|persons?|adults?|guests?)/
  );
  if (group) set('travelers', +group[1]);

  const amount = q.match(
    /(?:budget|spend|under|below|limit)[^\d]{0,20}(\d+(?:\.\d+)?)(k| lakh)?/
  );
  if (amount) {
    set(
      'budget',
      +amount[1] * (amount[2] === 'k' ? 1000 : amount[2] ? 100000 : 1)
    );
  }

  for (const [alias, canonical] of aliasToCanonical.entries()) {
    if (new RegExp(`(?:to |in |visit |instead of .+ )${alias}\\b`, 'i').test(q)) {
      set('dest', canonical);
      break;
    }
  }

  const origin = Object.keys(ORIGIN_HUBS).find(
    (n) =>
      q.includes(`from ${n.toLowerCase()}`) ||
      q.includes(`${n.toLowerCase()} se`) ||
      q.includes(`${n.toLowerCase()} से`)
  );
  if (origin) set('origin', origin);

  const dateMatch = q.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (dateMatch) {
    const test = new Date(`${dateMatch[1]}T12:00:00Z`);
    if (
      !Number.isFinite(+test) ||
      test.toISOString().slice(0, 10) !== dateMatch[1]
    ) {
      throw new Error('Enter a valid start date in YYYY-MM-DD format.');
    }
    set('start', dateMatch[1]);
  }

  const modes = [...q.matchAll(/\b(train|bus|flight|car)\b/g)];
  if (modes.length && !/keep.*(transport|flight|train|bus)/.test(q)) {
    const mode = modes[modes.length - 1][1];
    set(
      'transport',
      (mode[0].toUpperCase() + mode.slice(1)) as TransportMode
    );
  }

  if (/relax|slower|slow down/.test(q)) set('pace', 'Relaxed');
  else if (/packed|busier|busy pace/.test(q)) set('pace', 'Packed');
  else if (/balanced/.test(q)) set('pace', 'Balanced');

  for (const type of stays) {
    if (q.includes(type.toLowerCase())) set('stay', type);
  }
  if (/better hotel|upgrade.*(hotel|stay)/.test(q)) {
    set('stay', 'Premium Hotel');
  }

  for (const tag of validInterests) {
    const short = tag === 'Beaches' ? 'beach' : tag.toLowerCase();
    if (!q.includes(short)) continue;
    const removing = new RegExp(
      `(?:remove|skip|avoid|less|without) (?:the |more |all )?${short}`
    ).test(q);
    set(
      'interests',
      removing
        ? p.interests.filter((i) => i !== tag)
        : [...new Set([...p.interests, tag])]
    );
    set(
      'excluded',
      removing
        ? [...new Set([...(p.excluded || []), tag])]
        : (p.excluded || []).filter((i) => i !== tag)
    );
    if (tag === 'Adventure' && /more adventure/.test(q)) {
      set('pace', 'Packed');
    }
  }

  if (!handled) {
    throw new Error(
      'Could not apply that change. Try Ask Humsafar AI for conversational travel advice or specify duration, destination, transport, or stay tier.'
    );
  }
}

function buildResult(
  input: TripParams,
  c: CatalogCity,
  origin: [number, number],
  fxRates: Record<CurrencyCode, number>,
  liveQuote: LiveMarketQuote | null
): TripResult {
  const p = structuredClone(input);
  const rate = fxRates[p.currency] || 1;
  const log: [string, string][] = [];
  const t = transport(p, c, origin, liveQuote);
  log.push([
    'Transport',
    `${t.offers.length} round-trip estimates compared. Selected ${t.pick.mode}.`,
  ]);
  const h = accommodation(p, c, liveQuote);
  log.push([
    'Accommodation',
    `${h.offers.length} stay types compared for ${Math.max(1, p.days - 1)} nights.`,
  ]);
  let d = sightseeing(p, c, liveQuote);
  log.push([
    'Sightseeing',
    `${d.flatMap((x) => x.visits).length} visits grouped by area across ${p.days} days.`,
  ]);
  let b = budget(p, t, h, d);

  if (b.total * rate > p.budget && !p.economy) {
    p.economy = true;
    d = sightseeing(p, c, liveQuote);
    b = budget(p, t, h, d);
    log.push([
      'Budget',
      'Revised daily meals, local travel, and activity allowances to reduce shortfall.',
    ]);
  }
  log.push(['Budget', 'Calculated six expense categories.']);

  const warnings = [
    'Live market estimates reflect current fares and seasonal stays; confirm exact tickets and room availability prior to booking.',
  ];
  if (p.transport !== 'No preference' && p.transport !== t.pick.mode) {
    warnings.push(
      `Requested transport (${p.transport}) is unavailable for this route; selected ${t.pick.mode}.`
    );
  }
  if (b.total * rate > p.budget) {
    warnings.push(
      'Estimated total exceeds your target budget. Consider a more economical stay or fewer days.'
    );
  }
  if (p.notes) {
    warnings.push(`Special requirements noted: ${p.notes}`);
  }
  log.push([
    'Trip Planner',
    'Validated daily visiting slots, stay nights, and budget thresholds.',
  ]);

  const pricingMeta: PricingMeta = {
    mode: liveQuote ? 'live-grounded' : 'live-fx-estimated',
    updatedAt: new Date().toISOString(),
    fxRates,
    note:
      liveQuote?.marketNote ||
      `Calculated using live INR exchange rates and distance-adjusted regional benchmarks for ${c.stateName}.`,
    sources: liveQuote?.sources || [],
  };

  return {
    p,
    t,
    h,
    d,
    b,
    log,
    warnings,
    rate,
    origin,
    hub: c.hub,
    center: c.center,
    stateName: c.stateName,
    pricingMeta,
  };
}

async function readJson<T = unknown>(
  url: string | URL,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) {
    throw new Error(
      'Travel data provider is temporarily unavailable. Please retry.'
    );
  }
  return (await response.json()) as T;
}

export async function resolveCity(name: string): Promise<CatalogCity> {
  const key = name.trim().toLowerCase();
  const cached = cachedCities.get(key);
  if (cached) return cached;

  const geo = await readJson<{
    results?: Array<{
      name?: string;
      admin1?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
    }>;
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?countryCode=IN&count=5&language=en&name=${encodeURIComponent(
      name
    )}`
  );

  const city = geo.results?.find((v) => v.country_code === 'IN');
  if (!city) {
    throw new Error(
      'City or state not found in India. Try its English spelling or pick a state from the catalog.'
    );
  }

  const center: [number, number] = [city.latitude, city.longitude];
  let attractions: AttractionTuple[] = [];

  try {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.search = new URLSearchParams({
      action: 'query',
      list: 'geosearch',
      gscoord: center.join('|'),
      gsradius: '12000',
      gslimit: '50',
      format: 'json',
    }).toString();

    const data = await readJson<{
      query?: {
        geosearch?: Array<{ title: string; lat: number; lon: number }>;
      };
    }>(url, {
      headers: { 'User-Agent': 'HumsafarAI/1.0 (https://aistudio.google.com)' },
    });

    attractions = (data.query?.geosearch || [])
      .filter((v) =>
        /temple|fort|palace|park|museum|beach|lake|garden|waterfall|monument|cathedral|market|ghat|shrine|mosque|sanctuary|monastery|bridge/i.test(
          v.title
        )
      )
      .map((v) => [
        v.title,
        v.lat,
        v.lon,
        /beach/i.test(v.title)
          ? 'Beaches'
          : /lake|park|garden|waterfall/i.test(v.title)
          ? 'Nature'
          : 'Culture',
        v.title,
      ]);
  } catch {
    // Non-fatal: city remains routable even if Wikipedia geosearch yields zero stops
  }

  const areas: AttractionTuple[][] = [];
  for (let i = 0; i < attractions.length; i += 3) {
    areas.push(attractions.slice(i, i + 3));
  }

  const resolvedName = city.name || name.trim();
  const resolved: CatalogCity = {
    stateName: city.admin1 || 'India',
    canonicalDest: resolvedName,
    wikiTitle: resolvedName,
    base: 1200,
    center,
    hub: [`${resolvedName} city centre`, ...center],
    areas: areas.length ? areas : [[]],
    external: true,
  };

  if (cachedCities.size >= 100) {
    const oldestKey = cachedCities.keys().next().value;
    if (oldestKey) cachedCities.delete(oldestKey);
  }
  cachedCities.set(key, resolved);

  return resolved;
}

function normalizeLanguage(s: string): string {
  const pairs: Record<string, string> = {
    एक: '1',
    दो: '2',
    तीन: '3',
    चार: '4',
    पाँच: '5',
    पांच: '5',
    छह: '6',
    सात: '7',
    आठ: '8',
    नौ: '9',
    दस: '10',
    लोग: 'people',
    दिन: 'days',
    बजट: 'budget',
    सस्ता: 'cheaper',
    सस्ती: 'cheaper',
    ट्रेन: 'train',
    बस: 'bus',
    फ्लाइट: 'flight',
    गोवा: 'Goa',
    जयपुर: 'Jaipur',
    मनाली: 'Manali',
    केरल: 'Kerala',
    मुंबई: 'Mumbai',
    दिल्ली: 'Delhi',
  };

  let t = s.replace(/[०-९]/g, (x) => String(x.charCodeAt(0) - 2406));
  for (const [k, v] of Object.entries(pairs)) {
    t = t.replaceAll(k, ` ${v} `);
  }
  const roman: Record<string, string> = {
    ek: '1',
    do: '2',
    teen: '3',
    char: '4',
    chaar: '4',
    paanch: '5',
    panch: '5',
    chhe: '6',
    saat: '7',
    aath: '8',
    din: 'days',
    log: 'people',
    sasta: 'cheaper',
    sasti: 'cheaper',
  };
  return t
    .replace(
      /\b(ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|din|log|sasta|sasti)\b/gi,
      (x) => roman[x.toLowerCase()]
    )
    .replace(/\s+/g, ' ')
    .trim();
}

const editableKeys: Array<keyof TripParams> = [
  'origin',
  'dest',
  'start',
  'days',
  'travelers',
  'budget',
  'currency',
  'transport',
  'stay',
  'pace',
  'interests',
  'include',
  'omit',
  'economy',
  'notes',
];

async function geminiInterpretEdit(
  p: TripParams,
  msg: string,
  apiKey: string
): Promise<{ patch?: Partial<TripParams>; question?: string }> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({ current: p, request: msg }),
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You interpret English, Hindi, and Hinglish travel modification requests for Indian trips. ' +
        'Return JSON containing ONLY explicitly requested changes in `patch`, or a brief `question` if the request is ambiguous or unsupported. ' +
        'Allowed patch keys: origin, dest (any Indian state or city), start (YYYY-MM-DD), days (integer 1-30), travelers (integer 1-25), budget (positive number), currency (INR|USD|EUR), ' +
        'transport (Train|Bus|Flight|Car|No preference), stay (Hostel|Budget Hotel|Standard Hotel|Premium Hotel|Resort), pace (Relaxed|Balanced|Packed), ' +
        'interests (array of Beaches, Food, Nature, Culture, History, Shopping, Adventure, Nightlife), include (attraction names), omit (attraction names), economy (boolean), notes (string). ' +
        'Use English city or state names in India. Preserve unaffected settings.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          patch: {
            type: Type.OBJECT,
            properties: {
              origin: { type: Type.STRING },
              dest: { type: Type.STRING },
              start: { type: Type.STRING },
              days: { type: Type.INTEGER },
              travelers: { type: Type.INTEGER },
              budget: { type: Type.NUMBER },
              currency: { type: Type.STRING },
              transport: { type: Type.STRING },
              stay: { type: Type.STRING },
              pace: { type: Type.STRING },
              interests: { type: Type.ARRAY, items: { type: Type.STRING } },
              include: { type: Type.ARRAY, items: { type: Type.STRING } },
              omit: { type: Type.ARRAY, items: { type: Type.STRING } },
              economy: { type: Type.BOOLEAN },
              notes: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    question?: string;
    patch?: Record<string, unknown>;
  };

  if (parsed.question && parsed.question.trim()) {
    return { question: parsed.question.trim().slice(0, 300) };
  }

  const cleanPatch: Partial<TripParams> = {};
  if (parsed.patch && typeof parsed.patch === 'object') {
    for (const [k, v] of Object.entries(parsed.patch)) {
      if (
        editableKeys.includes(k as keyof TripParams) &&
        v !== undefined &&
        v !== null
      ) {
        (cleanPatch as Record<string, unknown>)[k] = v;
      }
    }
  }

  if (!Object.keys(cleanPatch).length) {
    return {
      question:
        'What would you like to update on this trip (destination, days, travelers, budget, stay, or transport)?',
    };
  }

  return { patch: cleanPatch };
}

export function validatePlan(p: TripParams): void {
  if (
    !p ||
    typeof p !== 'object' ||
    !locationPattern.test(p.origin || '') ||
    !locationPattern.test(p.dest || '') ||
    !Number.isInteger(p.days) ||
    p.days < 1 ||
    p.days > 30 ||
    !Number.isInteger(p.travelers) ||
    p.travelers < 1 ||
    p.travelers > 25 ||
    !Number.isFinite(p.budget) ||
    p.budget <= 0 ||
    p.budget > 100000000 ||
    !validCurrencies.includes(p.currency) ||
    !stays.includes(p.stay) ||
    !validPaces.includes(p.pace) ||
    !validTransports.includes(p.transport) ||
    !Array.isArray(p.interests)
  ) {
    throw new Error(
      'Check the origin, destination, dates, budget, transport, stay tier, and traveler count.'
    );
  }

  const start = new Date(`${p.start}T12:00:00Z`);
  if (
    !Number.isFinite(+start) ||
    start.toISOString().slice(0, 10) !== p.start
  ) {
    throw new Error('Choose a valid start date in YYYY-MM-DD format.');
  }

  if (
    p.notes !== undefined &&
    (typeof p.notes !== 'string' || p.notes.length > 500)
  ) {
    throw new Error('Special requirements must be 500 characters or fewer.');
  }

  for (const key of ['interests', 'include', 'omit', 'excluded'] as const) {
    const arr = p[key];
    if (
      arr &&
      (!Array.isArray(arr) ||
        arr.length > 80 ||
        arr.some((x) => typeof x !== 'string' || x.length > 180))
    ) {
      throw new Error('Invalid travel preferences.');
    }
  }
}

function withFallbackAsset(photoUrl: string, fallbackAsset?: string): string {
  if (!fallbackAsset || !photoUrl.startsWith('/api/photo?')) return photoUrl;
  const joiner = photoUrl.includes('?') ? '&' : '?';
  return photoUrl.includes('&fb=')
    ? photoUrl
    : `${photoUrl}${joiner}fb=${encodeURIComponent(fallbackAsset)}`;
}

async function enrichResultWithLiveImages(
  result: TripResult,
  cityData: CatalogCity
): Promise<void> {
  const wikiTitleMap = new Map<string, string>();
  for (const group of cityData.areas) {
    for (const entry of group) {
      wikiTitleMap.set(entry[0], entry[4] || entry[0]);
    }
  }

  const titlesToFetch = [cityData.wikiTitle, cityData.stateName];
  for (const day of result.d) {
    for (const v of day.visits) {
      if (!ATTRACTION_PHOTOS[v.name]) {
        titlesToFetch.push(wikiTitleMap.get(v.name) || v.name);
      }
    }
  }

  const liveImages = await fetchWikipediaImages(titlesToFetch);

  const localHeroFallback =
    cityData.localHeroImage ||
    DESTINATION_IMAGES[cityData.canonicalDest] ||
    DESTINATION_IMAGES.Hero;
  const heroFromWiki =
    liveImages[cityData.wikiTitle] || liveImages[cityData.stateName];
  result.heroImage = heroFromWiki
    ? withFallbackAsset(heroFromWiki, localHeroFallback)
    : localHeroFallback;

  const galleryMap = new Map<string, PhotoEntry>();
  if (result.heroImage) {
    galleryMap.set(result.heroImage, {
      src: result.heroImage,
      caption: `${cityData.canonicalDest} (${cityData.stateName})`,
      location: `${cityData.stateName}, India`,
    });
  }

  for (const day of result.d) {
    for (const v of day.visits) {
      const localPhoto = ATTRACTION_PHOTOS[v.name];
      const wikiKey = wikiTitleMap.get(v.name) || v.name;
      const liveUrl = liveImages[wikiKey];
      const fallbackUrl = localPhoto?.src || localHeroFallback;
      const resolvedUrl = liveUrl
        ? withFallbackAsset(liveUrl, fallbackUrl)
        : localPhoto?.src || result.heroImage;
      if (resolvedUrl) {
        v.photoUrl = resolvedUrl;
        if (!galleryMap.has(resolvedUrl)) {
          galleryMap.set(resolvedUrl, {
            src: resolvedUrl,
            caption: localPhoto?.caption || v.name,
            location:
              localPhoto?.location ||
              `${cityData.canonicalDest}, ${cityData.stateName}`,
          });
        }
      }
    }
  }

  result.gallery = Array.from(galleryMap.values());
}

export async function generateTripResult(
  rawPlan: TripParams,
  options: {
    geminiApiKey?: string;
    livePricing?: boolean;
    liveImages?: boolean;
    interpreter?: string;
  } = {}
): Promise<TripResult> {
  const p: TripParams = structuredClone(rawPlan);
  validatePlan(p);

  const destLower = p.dest.trim().toLowerCase();
  const canonical = aliasToCanonical.get(destLower);
  const cityData = canonical ? catalog[canonical] : await resolveCity(p.dest);
  p.dest = canonical || cityData.canonicalDest;

  const originLower = p.origin.trim().toLowerCase();
  const originHubKey = Object.keys(ORIGIN_HUBS).find(
    (n) => n.toLowerCase() === originLower
  );
  let originCoords: [number, number];
  if (originHubKey) {
    originCoords = ORIGIN_HUBS[originHubKey];
  } else {
    const originCatalogKey = aliasToCanonical.get(originLower);
    originCoords = originCatalogKey
      ? catalog[originCatalogKey].center
      : (await resolveCity(p.origin)).center;
  }

  const km = Math.max(80, distance(originCoords, cityData.center));
  const [fxRates, liveQuote] = await Promise.all([
    fetchLiveFxRates(),
    options.livePricing !== false && options.geminiApiKey
      ? fetchLiveMarketPrices(
          p,
          cityData.base,
          km,
          options.geminiApiKey,
          cityData.stateName
        )
      : Promise.resolve(null),
  ]);

  const result = buildResult(p, cityData, originCoords, fxRates, liveQuote);
  result.interpreter = options.interpreter || 'Humsafar AI';

  if (options.liveImages !== false) {
    await enrichResultWithLiveImages(result, cityData);
  } else {
    result.heroImage =
      cityData.localHeroImage ||
      DESTINATION_IMAGES[cityData.canonicalDest] ||
      DESTINATION_IMAGES.Hero;
  }

  if (cityData.external) {
    result.warnings.push(
      cityData.areas[0]?.length
        ? 'Nearby sights are sourced from Wikipedia geosearch. Confirm visiting hours before travel.'
        : 'Location mapped. No major landmarks were returned in this radius; unscheduled days are open exploration.'
    );
  }

  return result;
}

export async function processExploreQuotes(
  rawBody: unknown,
  geminiApiKey?: string
): Promise<{ status: number; body: { quotes: TripResult[] } | { error: string } }> {
  try {
    if (!rawBody || typeof rawBody !== 'object') {
      throw new Error('Invalid explore quotes payload.');
    }
    const { packages } = rawBody as { packages?: TripParams[] };
    if (!Array.isArray(packages) || !packages.length || packages.length > 20) {
      throw new Error('Invalid package list.');
    }

    for (const pkg of packages) {
      validatePlan(pkg);
    }

    const first = packages[0];
    const originLower = first.origin.trim().toLowerCase();
    const originHubKey = Object.keys(ORIGIN_HUBS).find(
      (n) => n.toLowerCase() === originLower
    );
    const originCoords: [number, number] = originHubKey
      ? ORIGIN_HUBS[originHubKey]
      : aliasToCanonical.get(originLower)
      ? catalog[aliasToCanonical.get(originLower)!].center
      : ORIGIN_HUBS.Mumbai;

    const batchTargets = packages.map((pkg) => {
      const cName = aliasToCanonical.get(pkg.dest.trim().toLowerCase()) || pkg.dest;
      const c = catalog[cName];
      const center = c?.center || [20.59, 78.96];
      return {
        dest: cName,
        stateName: c?.stateName || cName,
        fallbackBaseNightly: c?.base || 1250,
        fallbackKm: Math.max(80, distance(originCoords, center)),
      };
    });

    await prefetchBatchExploreMarketQuotes(
      first.origin,
      first.start,
      batchTargets,
      geminiApiKey
    );

    const quotes = await Promise.all(
      packages.map((pkg) =>
        generateTripResult(pkg, {
          geminiApiKey,
          livePricing: true,
          liveImages: false,
          interpreter: 'Live Market & AI',
        })
      )
    );

    return { status: 200, body: { quotes } };
  } catch (err: unknown) {
    return mapPlannerError(err);
  }
}

export async function processPlanPayload(
  rawBody: unknown,
  geminiApiKey?: string
): Promise<{ status: number; body: TripResult | { error: string } }> {
  try {
    if (!rawBody || typeof rawBody !== 'object') {
      throw new Error('Invalid trip planning payload.');
    }
    const {
      p: rawPlan,
      msg,
      livePricing = true,
      liveImages = true,
    } = rawBody as {
      p?: TripParams;
      msg?: unknown;
      livePricing?: boolean;
      liveImages?: boolean;
    };
    if (!rawPlan) {
      throw new Error('Missing trip configuration.');
    }

    const p: TripParams = structuredClone(rawPlan);
    validatePlan(p);
    let interpreter = livePricing && geminiApiKey ? 'Live Market & AI' : 'Live FX Planner';

    if (msg !== undefined && msg !== '') {
      if (typeof msg !== 'string' || msg.length > 1000) {
        throw new Error('Keep your trip request under 1,000 characters.');
      }
      const trimmedMsg = msg.trim();
      if (trimmedMsg) {
        if (geminiApiKey) {
          const result = await geminiInterpretEdit(p, trimmedMsg, geminiApiKey);
          if (result.question) {
            throw new Error(result.question);
          }
          Object.assign(p, result.patch);
          interpreter = 'Gemini AI';
        } else {
          modify(p, normalizeLanguage(trimmedMsg));
          interpreter = 'Guided planning';
        }
      }
    }

    const result = await generateTripResult(p, {
      geminiApiKey,
      livePricing,
      liveImages,
      interpreter,
    });

    return { status: 200, body: result };
  } catch (err: unknown) {
    return mapPlannerError(err);
  }
}

export function mapPlannerError(err: unknown): {
  status: number;
  body: { error: string };
} {
  const e = err as { name?: string; message?: string; status?: number };
  const rawMsg = String(e?.message || 'Planning failed.');
  if (e?.name === 'TimeoutError') {
    return {
      status: 504,
      body: { error: 'Upstream travel data provider timed out. Please retry.' },
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMsg)) {
    return {
      status: 502,
      body: {
        error:
          'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
      },
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
    return {
      status: 429,
      body: {
        error:
          'Gemini API quota limit reached. Please retry shortly or check your billing quota in Settings > Secrets.',
      },
    };
  }
  if (/UNAVAILABLE|503|high demand/i.test(rawMsg)) {
    return {
      status: 503,
      body: {
        error:
          'The AI model is temporarily busy due to high demand. Please retry in a few seconds.',
      },
    };
  }
  return {
    status: 400,
    body: { error: rawMsg.slice(0, 350) },
  };
}

export async function fetchWeatherForCoords(
  lat: number,
  lon: number
): Promise<{ temperatureC: number; windKmh: number; fetchedAt: string }> {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new Error('Invalid coordinates.');
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current: 'temperature_2m,wind_speed_10m',
    timezone: 'auto',
  }).toString();

  const data = await readJson<{
    current?: { temperature_2m?: number; wind_speed_10m?: number };
  }>(url);

  if (
    typeof data.current?.temperature_2m !== 'number' ||
    typeof data.current?.wind_speed_10m !== 'number'
  ) {
    throw new Error('Weather data is currently unavailable.');
  }

  return {
    temperatureC: data.current.temperature_2m,
    windKmh: data.current.wind_speed_10m,
    fetchedAt: new Date().toISOString(),
  };
}
