import { useEffect } from 'react';
import { bindPreviewNavigation } from '../../support/preview-navigation';
import { atlasView, type AtlasCard, type AtlasDetail } from '@rezics/document/atlas';
import { AtlasReleasePreview } from '../../../atlas/release';
import { AtlasBody } from '../../../atlas/detail';
import { AtlasSourcePreview } from '../../../atlas/sources';
import type { AtlasDrawing } from '../../../atlas/source-model';
import { useProgressSession } from '../../../atlas/progress-session';
import { ExplorationGalleryLink, ExplorationGroup } from '../../../atlas/exploration-library';
import { deLocalizeUrl } from '../../../paraglide/runtime.js';
import { useLocation, useRouter } from '@tanstack/react-router';
import { gallerySearch } from '../../../atlas/address';
import { GalleryContent } from '../../../atlas/gallery';
import { m } from '../../../paraglide/messages.js';
import { PageHeading } from '../../../shell/page-heading';
import { SearchVisit } from '../../../search/search-visit';
import { AppShell } from '../../../shell/shell';

const titles = [
  'The last train',
  'West Hill',
  'Old Town',
  'The ferry crossing',
  'Night service',
  'The market gates',
  'Platform six',
];
function editions(atlas: AtlasDetail): AtlasDetail[] {
  return Array.from({ length: 21 }, (_, i) =>
    i === 0
      ? atlas
      : {
          ...atlas,
          revision: 1 + (i % 5),
          published: 1 + (i % 5),
          latest: 1 + (i % 5),
          version: 1 + (i % 5),
          id: '0193f000-0000-7000-8000-' + String(100 + i).padStart(12, '0'),
          title:
            'Lantern Bay · ' + titles[i % 7] + (i < 7 ? '' : i < 14 ? ' — Winter timetable' : ' — Summer timetable'),
          description: [
            'Follow Mira from West Hill to the river crossing.',
            'Walk from the old quarry to the library.',
            'Find the market tram and the station entrance.',
            'Compare the two approaches to the quays.',
            'Trace the last trains across Lantern Bay.',
            'Check when the gates to Old Town close.',
            'Transfer from rail to the ferry at Old Town.',
          ][i % 7]!,
        },
  );
}

function Results({ items, reader }: { items: AtlasCard[]; reader: string | null }) {
  const query = gallerySearch(useLocation().search);
  if ('invalid' in query) return null;
  const matches = items.filter(
    (item) =>
      (!query.subjectId || item.subjectIds.includes(query.subjectId)) &&
      (item.title + ' ' + item.description).toLowerCase().includes(query.q?.toLowerCase() ?? ''),
  );
  const gap = query.cursor === 'gap';
  const start = query.cursor ? 20 : 0;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 px-3 py-5 sm:px-6">
      <GalleryContent
        query={query}
        session={{ reader, writable: !!reader }}
        remote={{
          status: 'ready',
          data: {
            items: gap ? [] : matches.slice(start, start + 20),
            next: gap ? 'more' : matches.length > start + 20 ? 'gap' : null,
            canManageRealm: false,
          },
          retry: () => {},
        }}
      />
    </div>
  );
}
export function AtlasJourney({
  atlas: original,
  drawings,
  unavailable,
  guest = false,
  workspace,
}: {
  workspace?: 'mine' | 'empty';
  guest?: boolean;
  unavailable: boolean;
  atlas: AtlasDetail;
  drawings: AtlasDrawing[];
}) {
  const router = useRouter();
  useEffect(
    () => bindPreviewNavigation({ router, document, deLocalizeUrl, onLocation: () => {}, onLimitation: () => {} }),
    [router],
  );
  const { pathname, search } = useLocation();
  const session = useProgressSession();
  const items = editions(original);
  if (guest) items.push(items.shift()!);
  const managed = items.map((item, index): AtlasDetail => ({
    ...item,
    editable: true,
    ...(index === 0 ? { version: 5, revision: 5, latest: 5, title: 'Lantern Bay · The night crossing' } : {}),
    ...(index === 1 || index === 3 ? { visibility: 'private', published: null, retired: index === 3 } : {}),
  }));
  const mine = workspace === 'empty' ? [] : managed;
  const selected = [...(workspace ? mine : []), ...items].find(
    (item) =>
      pathname.endsWith('/' + item.id) && (!search.revision || String(item.revision) === String(search.revision)),
  );
  const atlas = selected ?? original;
  const library = pathname.endsWith('/library/exploration');
  const view = pathname.endsWith('/' + atlas.id) ? atlasView(atlas.id, search) : null;
  return (
    <AppShell>
      <AtlasReleasePreview value={items}>
        <AtlasSourcePreview value={unavailable ? drawings.slice(0, 1) : drawings}>
          <div
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey ||
                !(event.target instanceof Element)
              )
                return;
              const link = event.target.closest('a');
              if (!link || link.target === '_blank') return;
              const url = new URL(link.href);
              if (
                !['/atlases', '/library/exploration', ...items.map((item) => '/atlases/' + item.id)].some((path) =>
                  url.pathname.endsWith(path),
                )
              )
                return;
              event.preventDefault();
              void router.navigate({ href: url.pathname + url.search });
            }}
          >
            {pathname.endsWith('/search') ? (
              <SearchVisit />
            ) : library ? (
              <article className="mx-auto max-w-4xl space-y-5 px-4 py-8">
                <PageHeading>{m.atlas_entry_exploration()}</PageHeading>
                <ExplorationGalleryLink />
                {!session?.book.local.runs.length && <p>{m.atlas_progress_empty()}</p>}
                {session &&
                  items
                    .filter((item) => session.book.local.runs.some((run) => run.atlasId === item.id))
                    .map((atlas) => (
                      <ExplorationGroup
                        key={atlas.id}
                        atlasId={atlas.id}
                        runs={session.book.local.runs.filter((run) => run.atlasId === atlas.id)}
                        session={session}
                        detail={unavailable ? null : atlas}
                        map={null}
                        current={{ status: unavailable ? 'unavailable' : 'ready', retry: () => {} }}
                      />
                    ))}
              </article>
            ) : view ? (
              <article className="mx-auto grid w-full max-w-6xl gap-3 px-3 py-2 sm:px-6">
                <AtlasBody
                  guest={guest}
                  atlas={atlas}
                  view={view}
                  writable={!guest}
                  pending={false}
                  before={undefined}
                  turn={() => {}}
                  refresh={() => {}}
                  write={{ busy: false, error: null, submit: async () => null }}
                />
              </article>
            ) : (
              <Results
                items={workspace && search.scope === 'mine' ? mine : items}
                reader={guest ? null : original.ownerId}
              />
            )}
          </div>
        </AtlasSourcePreview>
      </AtlasReleasePreview>
    </AppShell>
  );
}
