import {
  BookOpen,
  Boxes,
  ChefHat,
  Clapperboard,
  FilePenLine,
  Files,
  Gamepad2,
  LibraryBig,
  MessagesSquare,
  PanelsTopLeft,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { assetPageLabels } from '../../../zones/route-heading';
import { starterChoices } from './starters';

// Only describe the paths in the bundled starters. These labels never enter the saved configuration.
export const starterPageLabels = new Map<string, typeof m.zone_home>([
  ...assetPageLabels,
  ['guide', m.zones_guide_path],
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
  guide: Files,
  anime: Clapperboard,
  asset: Boxes,
  book: BookOpen,
  character: UsersRound,
  game: Gamepad2,
  manga: PanelsTopLeft,
  recipe: ChefHat,
  series: LibraryBig,
  'visual-novel': MessagesSquare,
};

const outlineHints: Record<string, Record<string, typeof m.zone_home>> = {
  asset: { 'my-assets': m.rw_catalogue_assets },
  guide: { '': m.zones_guide_start, guide: m.zones_guide_steps },
  book: { '': m.zones_create_book_home, editions: m.zones_create_book_editions, works: m.zones_create_book_works },
};

const writingStarters: Record<string, typeof m.zone_home> = {
  simple: m.zones_create_simple_help,
  guide: m.zones_guide_help,
};

export const starterOptions = starterChoices.map(({ id, labels, pages }) => ({
  id,
  labels,
  writingHelp: writingStarters[id],
  icon: starterIcons[id] ?? PanelsTopLeft,
  pages: pages.map((page) => ({ ...page, hint: outlineHints[id]?.[page.route] })),
}));
