import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { AtlasDetail, AtlasDraft } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { useMemo, useLayoutEffect, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { AtlasFailure, AtlasPending, versionLabel } from './gallery-parts';
import { publicationChanges } from './publication-model';
import { useAtlasHead, useAtlasRelease } from './release';

const names = {
  title: m.library_collection_title,
  description: m.library_collection_description,
  subjects: m.tpl_gallery_related,
  calendar: m.atlas_studio_calendar,
  start: m.atlas_studio_start,
  end: m.atlas_studio_end,
  initial: m.atlas_studio_initial,
  branches: m.atlas_studio_branches,
  order: m.library_archive_recovery_order_label,
  key: m.curation_key,
  floor: m.atlas_studio_floor,
  parent: m.atlas_studio_parent,
  source: m.atlas_reader_source,
  sheet: m.atlas_studio_sheet,
  marker: m.atlas_studio_marker,
  to: m.atlas_studio_portal,
  target: m.atlas_studio_target,
  date: m.correction_date,
  note: m.atlas_world_event_note,
  subject: m.home_card_kind_subject,
  from: m.atlas_studio_from,
  until: m.atlas_studio_until,
  branch: m.atlas_studio_branch,
  chapter: m.atlas_studio_chapter,
  choice: m.atlas_reader_choice,
  spoiler: m.editor_behavior_spoiler,
};
const kinds = {
  atlas: m.atlas_embed_title,
  sheet: m.atlas_studio_sheet,
  event: m.music_context_event,
  marker: m.atlas_studio_marker,
};
type Changes = ReturnType<typeof publicationChanges>;

function value(item: Changes[number]['fields'][number]['after']) {
  if (item === undefined) return '—';
  if (item === null) return m.footprint_undated();
  if (item === true) return m.atlas_studio_spoiler();
  return String(item);
}

function Rows({ items, from, to, current }: { items: Changes; from: string | null; to: string; current: boolean }) {
  const { start, controls } = usePage(items.length);
  return (
    <div className="min-w-0 space-y-2">
      {controls}
      {!items.length ? (
        <p role="status" className="text-muted-foreground">
          {m.atlas_reader_no_results()}
        </p>
      ) : null}
      <div key={start} className="divide-y">
        {items.slice(start, start + pageSize).map(({ name, kind, fields, key, added, removed }, index) => (
          <NativeDisclosure
            key={key}
            open={current && index === 0}
            className="wrap-anywhere"
            label={
              <span className="min-w-0">
                <span className="text-xs font-normal text-muted-foreground">
                  {from === null
                    ? null
                    : (added
                        ? m.package_project_added()
                        : removed
                          ? m.package_project_removed()
                          : m.package_project_changed()) + ' · '}
                  {kinds[kind]()}
                </span>
                <span className="block">
                  <bdi>{name}</bdi>
                </span>
              </span>
            }
          >
            <dl className="grid min-w-0 gap-3">
              {fields.map(({ field, before, after }) => (
                <div key={field} className="grid min-w-0 gap-1">
                  <dt className="font-medium">{names[field]()}</dt>
                  <dd className="grid min-w-0 gap-2 whitespace-pre-wrap sm:grid-flow-col sm:auto-cols-fr">
                    {from !== null ? (
                      <div className="text-muted-foreground">
                        <span className="block text-xs">{from}</span>
                        <bdi>{value(before)}</bdi>
                      </div>
                    ) : null}
                    <div>
                      <span className="block text-xs text-muted-foreground">{to}</span>
                      <bdi>{value(after)}</bdi>
                    </div>
                  </dd>
                </div>
              ))}
            </dl>
          </NativeDisclosure>
        ))}
      </div>
    </div>
  );
}

function Records({
  atlas,
  baseline,
  to,
  current = false,
}: {
  atlas: AtlasDraft;
  to: string;
  baseline?: AtlasDetail;
  current?: boolean;
}) {
  const from = baseline ? (current ? m.access_review_current() + ' · ' : '') + versionLabel(baseline.revision) : null;
  const [search, type] = useState('');
  const rows = useMemo(() => publicationChanges(atlas, baseline), [atlas, baseline]);
  const term = search.trim().normalize('NFKC').toLowerCase();
  const items = term
    ? rows.filter((item) =>
        [
          item.name,
          kinds[item.kind](),
          ...item.fields.flatMap(({ field, before, after }) => [names[field](), value(before), value(after)]),
        ]
          .join(' ')
          .normalize('NFKC')
          .toLowerCase()
          .includes(term),
      )
    : rows;
  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="font-semibold">
        {from ? (
          <>
            {m.changes_title()} · {from} → {to}
          </>
        ) : (
          <>
            {m.studio_revision_selected()} · {to}
          </>
        )}
        {' (' + rows.length + ')'}
      </h3>
      {rows.length > pageSize ? (
        <Input
          type="search"
          aria-label={m.nav_search()}
          placeholder={m.nav_search()}
          value={search}
          onChange={(event) => type(event.currentTarget.value)}
        />
      ) : null}
      {rows.length ? (
        <Rows key={term} items={items} from={from} to={to} current={current} />
      ) : (
        <p>{current ? m.atlas_studio_current_matches() : m.atlas_world_no_changes()}</p>
      )}
    </div>
  );
}

/** Compare only the authorized fields of this atlas. No linked Posts or private progress. */
export function CurrentComparison({
  origin,
  draft,
  notice,
}: {
  origin: AtlasDetail;
  draft?: AtlasDraft;
  notice?: RefObject<HTMLElement | null>;
}) {
  const [ready, start] = useState(false);
  useVisibleRead(origin.id, ready ? null : 0, () => start(true));
  const remote = useAtlasHead(ready ? origin.id : null);
  useLayoutEffect(() => {
    // The result can extend below the fixed save bar after the initial alert receives focus.
    if (
      notice?.current &&
      document.activeElement === notice.current &&
      remote.status !== 'idle' &&
      remote.status !== 'loading'
    )
      notice.current.scrollIntoView({ block: 'start' });
  }, [notice, remote.status]);
  if (remote.status === 'loading' || remote.status === 'idle') return <AtlasPending />;
  const current = remote.data;
  if (
    !current ||
    !current.editable ||
    current.retired ||
    current.ownerId !== origin.ownerId ||
    current.realmId !== origin.realmId ||
    current.latest !== current.revision ||
    current.version < origin.version
  )
    return <AtlasFailure unavailable={remote.status !== 'error'} retry={remote.retry} />;
  return (
    <Records
      atlas={draft ?? origin}
      to={draft ? m.atlas_studio_submission() : versionLabel(origin.revision)}
      baseline={current}
      current
    />
  );
}

export function PublicationReview({ atlas }: { atlas: AtlasDetail }) {
  const compare = atlas.published !== null && atlas.revision !== atlas.published;
  const remote = useAtlasRelease(compare ? { id: atlas.id } : null);
  if (!compare) return <Records atlas={atlas} to={versionLabel(atlas.revision)} />;
  if (remote.status === 'loading' || remote.status === 'idle') return <AtlasPending />;
  if (!remote.data || remote.data.revision !== atlas.published)
    return <AtlasFailure unavailable={remote.status !== 'error'} retry={remote.retry} />;
  return <Records atlas={atlas} to={versionLabel(atlas.revision)} baseline={remote.data} />;
}
