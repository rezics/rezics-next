import { useNavigate, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import {
  AppWindow,
  ArrowRight,
  AudioLines,
  Box,
  BrainCircuit,
  Package,
  Shapes,
  Sparkles,
  Wrench,
  BookOpen,
  Boxes,
  CalendarDays,
  Clapperboard,
  CodeXml,
  Compass,
  Film,
  Folders,
  Gamepad2,
  Grid2X2,
  Gauge,
  LibraryBig,
  MessagesSquare,
  BookOpenText,
  Palette,
  PanelsTopLeft,
  PenLine,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { assetCodeLabel, browseAssetKinds } from '../features/catalogue/asset-codes';
import { useOperation } from '../kernel/exposure';
import { useAdvancedSearch } from '../search/advanced-admission';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchPageHref } from '../search/search-address';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';

import type { Occupations, Role } from './occupations';

const assetIcons = {
  model: Box,
  sprite: Grid2X2,
  animation: Clapperboard,
  material: Palette,
  vfx: Sparkles,
  ui: PanelsTopLeft,
  audio: AudioLines,
};

type Destination = { title: string; href: string; icon: LucideIcon; all?: { label: string; href: string } };

function Group({ heading, items }: { heading: string; items: Destination[] }) {
  const router = useRouter();
  const navigate = useNavigate();
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href) return;
    rememberHistoryReturnFocus(router, 'browse-by-type', event);
    event.preventDefault();
    void navigate({ href });
  };
  return (
    <section className="min-w-0">
      <h2 className="mb-2 text-xl font-semibold tracking-tight">{heading}</h2>
      <ul className="grid grid-cols-2 gap-x-3 border-y py-1">
        {items.map(({ title, href, icon: Icon, all }) => (
          <li key={href} className={all ? 'col-span-full grid grid-cols-2 items-center gap-x-3' : 'flex min-w-0'}>
            <a
              href={href}
              data-history-return-key={href}
              onClick={open}
              className="inline-flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 font-medium wrap-anywhere rounded-md px-1 hover:bg-muted focus-visible:outline-2 underline-offset-4 hover:underline"
            >
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              {title}
            </a>
            {all && (
              <a
                href={all.href}
                data-history-return-key={all.href}
                onClick={open}
                className="inline-flex min-h-11 min-w-0 wrap-anywhere items-center gap-2 text-sm font-medium rounded-md px-1 hover:bg-muted focus-visible:outline-2 underline-offset-4 hover:underline"
              >
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                {all.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BrowseByType({ occupations, heading }: { occupations: Occupations; heading?: string }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (rootRef.current) restoreHistoryReturnFocus(router, 'browse-by-type', rootRef.current);
  }, [router]);
  const locale = getLocale();
  const music = useOperation('music.view');
  const about = useOperation('subject.search_about');
  const events = useAdvancedSearch();
  const root = '/' + locale;
  const search = (type: string, query?: Record<string, string>) =>
    searchPageHref(locale, new URLSearchParams({ type, ...query }));
  const browseAssets = (kind?: string) => {
    const query = new URLSearchParams();
    query.append('f.type', 'rezics:CreativeAsset');
    query.append('f.type', 'rezics:AssetVersion');
    if (kind) query.set('f.rezics:assetKind', kind);
    return searchPageHref(locale, query);
  };
  const creators = (role: Role, keyword: string) => {
    const concept = occupations[role];
    return search('schema:Person', concept ? { 'f.wdt:P106': concept } : { q: keyword });
  };
  return (
    <div ref={rootRef} className="@container mx-auto max-w-6xl py-3">
      <PageHeading>{heading ?? m.discover_by_type()}</PageHeading>
      <div className="mt-4 grid items-start gap-x-10 gap-y-6 @min-[44rem]:grid-cols-2">
        <Group
          heading={m.discover_works()}
          items={[
            { title: m.rw_home_books(), icon: BookOpen, href: root + '/books' },
            { title: m.library_anilist_media_manga(), icon: PanelsTopLeft, href: search('schema:ComicSeries') },
            { title: m.discover_games(), icon: Gamepad2, href: search('schema:VideoGame') },
            {
              title: m.library_playlog_visual_novels(),
              icon: BookOpenText,
              href: searchPageHref(
                locale,
                new URLSearchParams({ condition: JSON.stringify({ saved: 'visual-novel/all' }) }),
              ),
            },
            {
              title: m.discover_ai_models(),
              icon: BrainCircuit,
              href: searchPageHref(
                locale,
                new URLSearchParams([
                  ['f.type', 'rezics:AIModel'],
                  ['f.type', 'rezics:AIModelRelease'],
                  ['f.type', 'rezics:AIModelFamily'],
                ]),
              ),
            },
            { title: m.discover_benchmark_methods(), icon: Gauge, href: search('rezics:Benchmark') },
            {
              title: m.zone_statistic_applications(),
              icon: AppWindow,
              href: search('schema:SoftwareApplication'),
              all: {
                label: m.discover_apps_and_games(),
                href: searchPageHref(
                  locale,
                  new URLSearchParams([
                    ['f.type', 'schema:SoftwareApplication'],
                    ['f.type', 'schema:VideoGame'],
                  ]),
                ),
              },
            },
            { title: m.discover_films(), icon: Film, href: search('schema:Movie') },
            { title: m.discover_tv(), icon: Clapperboard, href: search('schema:TVSeries') },
            { title: m.discover_videos(), icon: Video, href: search('rezics:VideoWork') },
          ]}
        />
        <Group
          heading={m.literary_reader_explore()}
          items={[
            {
              title: m.discover_benchmarks(),
              icon: Gauge,
              href: root + '/benchmarks',
              all: { label: m.discover_benchmark_reports(), href: root + '/benchmarks?view=reports' },
            },
            {
              title: m.discover_zones(),
              icon: Compass,
              href: root + '/zones',
              all: { label: m.discover_zone_directory(), href: root + '/zones?view=all' },
            },
            {
              title: m.discover_realms(),
              icon: Boxes,
              href: root + '/realms/directory',
              all: { label: m.discover_realm_directory(), href: root + '/realms/directory?view=all' },
            },
            { title: m.board_directory_discussion(), icon: MessagesSquare, href: root + '/discussions' },
            { title: m.following_kind_collection(), icon: Folders, href: root + '/collections' },
            ...(events ? [{ title: m.event_title(), icon: CalendarDays, href: root + '/search/events' }] : []),
            ...(about ? [{ title: m.search_about_title(), icon: BookOpen, href: root + '/search/about' }] : []),
            { title: m.wikidesk_title(), icon: LibraryBig, href: root + '/catalogue' },
          ]}
        />
        <div className="space-y-6">
          <Group
            heading={m.character_person_people()}
            items={[{ title: m.discover_all_people(), icon: Users, href: search('schema:Person') }]}
          />
          <Group
            heading={m.discover_creators()}
            items={[
              { title: m.discover_writers(), icon: PenLine, href: creators('writers', m.discover_writer()) },
              { title: m.discover_video_creators(), icon: Video, href: creators('video', m.discover_video_creator()) },
              { title: m.discover_artists(), icon: Palette, href: creators('artists', m.discover_artist()) },
              { title: m.discover_developers(), icon: CodeXml, href: creators('developers', m.discover_developer()) },
            ]}
          />
        </div>
        <Group
          heading={m.rw_catalogue_assets()}
          items={[
            {
              title: m.zone_assets(),
              icon: Shapes,
              href: root + '/assets',
              all: { label: m.asset_search_scope(), href: browseAssets() },
            },
            ...(music ? [{ title: m.open_music_title(), icon: AudioLines, href: root + '/music' }] : []),
            ...browseAssetKinds.map((kind) => ({
              title: kind === 'sprite' ? m.asset_search_sheets() : assetCodeLabel(kind, locale),
              icon: assetIcons[kind],
              href: browseAssets(kind),
            })),
            { title: m.asset_tool_all(), icon: Wrench, href: root + '/catalogue/tools' },
            { title: m.rw_catalogue_element(), icon: Gamepad2, href: search('rezics:GameElement') },
            {
              title: m.rw_catalogue_package(),
              icon: Package,
              href: search('rezics:Package'),
              all: { label: m.rw_catalogue_package_release(), href: search('rezics:PackageRelease') },
            },
          ]}
        />
      </div>
    </div>
  );
}
