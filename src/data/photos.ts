import { INDIAN_STATES_CATALOG } from './indianStates.ts';
import type { PhotoEntry } from '../types/trip.ts';

export const DESTINATION_IMAGES: Record<string, string> = {
  Goa: '/assets/aistudio/goa_470e4f6a.jpg',
  Jaipur: '/assets/aistudio/hawa-mahal_9e87d557.jpg',
  Rajasthan: '/assets/aistudio/hawa-mahal_9e87d557.jpg',
  Manali: '/assets/aistudio/manali_a78b47a1.jpg',
  'Himachal Pradesh': '/assets/aistudio/manali_a78b47a1.jpg',
  Kerala: '/assets/aistudio/kerala_8c713ff1.jpg',
  Coast: '/assets/aistudio/coast_bead9e38.jpg',
  Hero: '/assets/aistudio/hero_ba63b1b7.jpg',
};

export const ATTRACTION_PHOTOS: Record<string, PhotoEntry> = {
  'Anjuna Beach': {
    src: '/assets/aistudio/anjuna-beach_61788050.jpg',
    caption: 'Anjuna Beach shoreline & shacks',
    location: 'North Goa',
  },
  'Chapora Fort': {
    src: '/assets/aistudio/chapora-fort_1c7cd95b.jpg',
    caption: 'Chapora Fort overlooking the Arabian Sea',
    location: 'North Goa',
  },
  'Vagator Beach': {
    src: '/assets/aistudio/vagator-beach_bfd9b408.jpg',
    caption: 'Vagator Beach cliffs & red laterite coast',
    location: 'North Goa',
  },
  Fontainhas: {
    src: '/assets/aistudio/fontainhas_ea553887.jpg',
    caption: 'Fontainhas Latin Quarter heritage lanes',
    location: 'Panaji, Goa',
  },
  'Miramar Beach': {
    src: '/assets/aistudio/miramar-beach_afca1e25.jpg',
    caption: 'Miramar Beach promenade',
    location: 'Panaji, Goa',
  },
  'Colva Beach': {
    src: '/assets/aistudio/colva-beach_03832bd7.jpg',
    caption: 'Colva Beach palm shoreline',
    location: 'South Goa',
  },
  'Benaulim Beach': {
    src: '/assets/aistudio/benaulim-beach_e1b2e954.jpg',
    caption: 'Benaulim Beach fishing boats at dawn',
    location: 'South Goa',
  },
  'Palolem Beach': {
    src: '/assets/aistudio/palolem-beach_8ba2d245.jpg',
    caption: 'Palolem crescent bay',
    location: 'South Goa',
  },
  'Hawa Mahal': {
    src: '/assets/aistudio/hawa-mahal_9e87d557.jpg',
    caption: 'Hawa Mahal honeycomb facade',
    location: 'Jaipur, Rajasthan',
  },
  'City Palace': {
    src: '/assets/aistudio/city-palace_83b7fcbf.jpg',
    caption: 'City Palace royal courtyards',
    location: 'Jaipur, Rajasthan',
  },
  'Amber Fort': {
    src: '/assets/aistudio/amber-fort_dda54dd3.jpg',
    caption: 'Amber Fort ramparts & Maota Lake',
    location: 'Amer, Jaipur',
  },
  'Jal Mahal waterfront': {
    src: '/assets/aistudio/jal-mahal-waterfront_f46ddd09.jpg',
    caption: 'Jal Mahal on Man Sagar Lake',
    location: 'Jaipur, Rajasthan',
  },
  'Hadimba Temple': {
    src: '/assets/aistudio/hadimba-temple_d6a3dcf7.jpg',
    caption: 'Hadimba Devi Temple in cedar forest',
    location: 'Manali, Himachal Pradesh',
  },
  'Solang Valley': {
    src: '/assets/aistudio/solang-valley_aa8d1580.jpg',
    caption: 'Solang Valley alpine meadows & peaks',
    location: 'Manali, Himachal Pradesh',
  },
  'Old Manali': {
    src: '/assets/aistudio/manali_a78b47a1.jpg',
    caption: 'Beas River & Himalayan valley view',
    location: 'Manali, Himachal Pradesh',
  },
  'Alappuzha Beach': {
    src: '/assets/aistudio/alappuzha-beach_39004c6f.jpg',
    caption: 'Alappuzha Beach historic pier at sunset',
    location: 'Alappuzha, Kerala',
  },
  'Alleppey Lighthouse': {
    src: '/assets/aistudio/alleppey-lighthouse_79a69d1f.jpg',
    caption: 'Alleppey Lighthouse coastal tower',
    location: 'Alappuzha, Kerala',
  },
  'Punnamada Lake': {
    src: '/assets/aistudio/hero_ba63b1b7.jpg',
    caption: 'Punnamada Lake traditional kettuvallam houseboat',
    location: 'Alappuzha, Kerala',
  },
  'Vijay Beach Park': {
    src: '/assets/aistudio/kerala_8c713ff1.jpg',
    caption: 'Lush Kerala hills & greenery',
    location: 'Kerala',
  },
};

export function getDestinationImage(
  dest: string,
  liveImages?: Record<string, string>
): string {
  const clean = dest.trim().toLowerCase();
  const stateEntry = INDIAN_STATES_CATALOG.find(
    (s) =>
      s.state.toLowerCase() === clean ||
      s.city.toLowerCase() === clean ||
      s.aliases?.some((a) => a.toLowerCase() === clean)
  );

  if (liveImages) {
    const liveKey = Object.keys(liveImages).find(
      (k) => k.toLowerCase() === clean
    );
    if (liveKey && liveImages[liveKey]) return liveImages[liveKey];

    if (stateEntry && liveImages[stateEntry.wikiTitle]) {
      return liveImages[stateEntry.wikiTitle];
    }
  }

  const localKey = Object.keys(DESTINATION_IMAGES).find(
    (k) => k.toLowerCase() === clean
  );
  if (localKey) return DESTINATION_IMAGES[localKey];

  if (stateEntry?.localHeroImage) return stateEntry.localHeroImage;

  return DESTINATION_IMAGES.Hero;
}
