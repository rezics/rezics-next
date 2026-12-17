import { useNavigate } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import {
  AppWindow,
  AudioLines,
  Box,
  BrainCircuit,
  Package,
  Shapes,
  Sparkles,
  Wrench,
  BookOpen,
  Boxes,
  Clapperboard,
  CodeXml,
  Compass,
  Film,
  Folders,
  Gamepad2,
  LibraryBig,
  MessagesSquare,
  Palette,
  PanelsTopLeft,
  PenLine,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchOverlayHref } from '../search/search-overlay-address';
import { PageHeading } from '../shell/page-heading';

const roles = ['writers', 'video', 'artists', 'developers'] as const;
type Role = (typeof roles)[number];
type Occupations = Partial<Record<Role, string>>;

/** The public index can bind each shortcut to an exact occupation Concept in this deployment. */
export function occupationIds(value: unknown): Occupations {
  if (typeof value !== 'string' || value.length > 1024) return {};
  const params = new URLSearchParams(value);
  const ids: Occupations = {};
  for (const role of roles) {
    const id = params.get(role);
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
      ids[role] = id.toLowerCase();
  }
  return ids;
}

type Destination = { title: string; href: string; icon: LucideIcon; all?: { label: string; href: string } };

function Group({ heading, items }: { heading: string; items: Destination[] }) {
  const navigate = useNavigate();
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    void navigate(href.includes('#search') ? { href, resetScroll: false, hashScrollIntoView: false } : { href });
  };
  return (
    <section className="min-w-0">
      <h2 className="mb-2 text-xl font-semibold tracking-tight">{heading}</h2>
      <ul className="divide-y border-y">
        {items.map(({ title, href, icon: Icon, all }) => (
          <li key={href} className="flex flex-wrap items-center justify-between gap-x-3">
            <a
              href={href}
              onClick={open}
              className="inline-flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere underline-offset-4 hover:underline"
            >
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              {title}
            </a>
            {all && (
              <a
                href={all.href}
                onClick={open}
                className="inline-flex ui-touch-target min-h-9 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {all.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BrowseByType({ occupations }: { occupations: Occupations }) {
  const root = '/' + getLocale();
  const search = (type: string, query?: Record<string, string>) =>
    searchOverlayHref(root + '/discover', new URLSearchParams({ type, ...query }));
  const browseAssets = (kind?: string) => {
    const query = new URLSearchParams();
    query.append('f.type', 'rezics:CreativeAsset');
    query.append('f.type', 'rezics:AssetVersion');
    if (kind) query.set('f.rezics:assetKind', kind);
    return searchOverlayHref(root + '/discover', query);
  };
  const creators = (role: Role, keyword: string) => {
    const concept = occupations[role];
    return search('schema:Person', concept ? { 'f.wdt:P106': concept } : { q: keyword });
  };
  return (
    <div className="@container mx-auto max-w-6xl py-6">
      <PageHeading>{m.discover_by_type()}</PageHeading>
      <div className="mt-8 grid items-start gap-x-10 gap-y-8 @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3">
        <Group
          heading={m.literary_reader_explore()}
          items={[
            {
              title: m.following_kind_zone(),
              icon: Compass,
              href: root + '/zones',
              all: { label: m.zone_directory_heading(), href: root + '/zones?view=all' },
            },
            {
              title: m.following_kind_realm(),
              icon: Boxes,
              href: root + '/realms/directory',
              all: { label: m.realm_directory_heading(), href: root + '/realms/directory?view=all' },
            },
            { title: m.board_directory_discussion(), icon: MessagesSquare, href: root + '/discussions' },
            { title: m.following_kind_collection(), icon: Folders, href: root + '/collections' },
            { title: m.wikidesk_title(), icon: LibraryBig, href: root + '/catalogue' },
          ]}
        />
        <Group
          heading={m.discover_works()}
          items={[
            { title: m.rw_home_books(), icon: BookOpen, href: root + '/books' },
            { title: m.discover_games(), icon: Gamepad2, href: search('schema:VideoGame') },
            {
              title: m.discover_ai_models(),
              icon: BrainCircuit,
              href: searchOverlayHref(
                root + '/discover',
                new URLSearchParams([
                  ['f.type', 'rezics:AIModel'],
                  ['f.type', 'rezics:AIModelRelease'],
                  ['f.type', 'rezics:AIModelFamily'],
                ]),
              ),
            },
            { title: m.footprint_software(), icon: AppWindow, href: search('schema:SoftwareApplication') },
            { title: m.library_anilist_media_manga(), icon: PanelsTopLeft, href: search('schema:ComicSeries') },
            { title: m.discover_films(), icon: Film, href: search('schema:Movie') },
            { title: m.discover_tv(), icon: Clapperboard, href: search('schema:TVSeries') },
          ]}
        />
        <Group
          heading={m.rw_catalogue_assets()}
          items={[
            { title: m.rw_catalogue_asset(), icon: Shapes, href: browseAssets() },
            { title: m.asset_tool_all(), icon: Wrench, href: root + '/catalogue/tools' },
            { title: m.rw_catalogue_code_model(), icon: Box, href: browseAssets('model') },
            { title: m.rw_catalogue_code_animation(), icon: Clapperboard, href: browseAssets('animation') },
            { title: m.rw_catalogue_code_material(), icon: Palette, href: browseAssets('material') },
            { title: m.rw_catalogue_code_vfx(), icon: Sparkles, href: browseAssets('vfx') },
            { title: m.rw_catalogue_code_ui(), icon: PanelsTopLeft, href: browseAssets('ui') },
            { title: m.rw_catalogue_code_audio(), icon: AudioLines, href: browseAssets('audio') },
            { title: m.rw_catalogue_element(), icon: Gamepad2, href: search('rezics:GameElement') },
            {
              title: m.rw_catalogue_package(),
              icon: Package,
              href: search('rezics:Package'),
              all: { label: m.rw_catalogue_package_release(), href: search('rezics:PackageRelease') },
            },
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
      </div>
    </div>
  );
}
