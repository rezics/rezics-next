import {
  BookOpen,
  ChefHat,
  Clapperboard,
  FilePenLine,
  Gamepad2,
  LibraryBig,
  MessagesSquare,
  PanelsTopLeft,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { starterChoices } from './starters';

// Only describe the paths in the bundled starters. These labels never enter the saved configuration.
export const starterPageLabels = new Map<string, typeof m.zone_home>([
  ['editions', m.subject_editions],
  ['works', m.subject_works],
  ['add-ons', m.zones_create_addons],
  ['releases', m.subject_releases],
  ['volumes', m.book_contents_manga_volumes],
  ['films', m.discover_films],
  ['series', m.discover_tv],
  ['book-series', m.work_franchise_kind_book_series],
  ['creative-works', m.zones_create_series],
]);

const starterIcons: Record<string, LucideIcon> = {
  simple: FilePenLine,
  anime: Clapperboard,
  book: BookOpen,
  character: UsersRound,
  game: Gamepad2,
  manga: PanelsTopLeft,
  recipe: ChefHat,
  series: LibraryBig,
  'visual-novel': MessagesSquare,
};

const outlineHints: Record<string, Record<string, typeof m.zone_home>> = {
  book: { '': m.zones_create_book_home, editions: m.zones_create_book_editions, works: m.zones_create_book_works },
};

export const starterOptions = starterChoices.map(({ id, labels, pages }) => ({
  id,
  labels,
  icon: starterIcons[id] ?? PanelsTopLeft,
  pages: pages.map((page) => ({ ...page, hint: outlineHints[id]?.[page.route] })),
}));
