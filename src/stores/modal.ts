import { create } from 'zustand';
import type { MediaItem } from '../lib/types';

/* Which title's detail modal is open. `target` is the seed card data (for the
 * instant placeholder + initial title/meta); the modal fetches full /api/meta on
 * top. null → closed. Mirrors the vanilla openInfoModal(ds)/closeInfoModal flow. */

export interface ModalTarget {
  id: string | number;
  type?: MediaItem['type'];
  title?: string;
  year?: string | number;
  rating?: number;
  genre?: string;
  poster?: string;
  seed?: number;
  /** IMDb id, when the card that was clicked already carried one (`MediaItem.imdb` — the
   *  backend attaches it to every catalog card it lets through). Carried here PURELY so the
   *  add-on stream fan-out can start on the click instead of after /api/meta returns: it is
   *  the only field of the detail payload that request exists to supply which the row
   *  already knows. `meta.imdb` still wins once it lands — see the fan-out effect in
   *  DetailModal. Absent on a deep link and on Continue Watching, both of which fall back
   *  to the old behaviour rather than getting it wrong. */
  imdb?: string;
  /** the add-on's own content type for a card whose catalog is not movie/series — see MediaItem */
  addonType?: string;
  /** the picture the card was showing big, for the title screen to open on the same one (the Prime
   *  page's `bgArt`); absent, it shows `meta.backdrop` */
  backdrop?: string;
  /** when reopened from Continue Watching for a series, the episode to resume */
  resumeEp?: { season: number; episode: number };
  /** opened from the Prime page: its title panel as it stood, which the title screen's column starts
   *  with (TvDetail) */
  pv?: PvHead;
}

/** The Prime page's title panel, as text: what it showed, for the title screen to show the same. */
export interface PvHead {
  /** the wordmark's address, or '' where the name stands instead */
  logo: string;
  name: string;
  badge: string;
  callout: string;
  facts: { key: 'match' | 'genre' | 'year' | 'run' | 'age'; text: string }[];
  synopsis: string;
  /** the panel was still holding its facts back for the detail (lib/pvFacts holdFacts) */
  wait?: boolean;
}

interface ModalState {
  target: ModalTarget | null;
  open: (t: ModalTarget) => void;
  close: () => void;
}

export const useModal = create<ModalState>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));

/** Convenience: open the modal from a catalog MediaItem. */
export function openItem(item: MediaItem, seed = 0): ModalTarget {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    year: item.year,
    rating: item.rating,
    genre: item.genre,
    poster: item.poster,
    imdb: typeof item.imdb === 'string' ? item.imdb : undefined,
    addonType: typeof item.addonType === 'string' ? item.addonType : undefined,
    seed,
  };
}
