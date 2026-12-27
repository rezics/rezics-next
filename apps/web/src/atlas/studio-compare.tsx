import type { AtlasDefinition, AtlasDetail, AtlasSheet } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ArrowLeftRight, Eye, EyeOff, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { previewDialog, previewTitle } from './gallery-parts';
import type { PreviewScene } from './reader';
import type { TimelineBlock } from './reader-model';
import { useAtlasSource } from './sources';
import {
  compareAtlasViews,
  comparisonStart,
  type Comparison as Compared,
  type ComparisonView,
} from './studio-compare-model';
import type { StudioSelection } from './studio-events';
import { AtlasKeyField, eventLabel, NumberField, sheetOptions } from './studio-fields';
import { reasonText } from './studio-reasons';

type Props = {
  atlas: AtlasDetail;
  scene: PreviewScene;
  withoutPosts: ReadonlySet<string>;
  repair: (selection: StudioSelection) => void;
};
type Block = TimelineBlock | 'layer' | undefined;
type Row = {
  label: string;
  detail: string;
  note?: string | undefined;
  selection: StudioSelection;
  before: Block;
  after: Block;
};
type Results = Pick<Props, 'repair'> & { changes: boolean; query: string; reset: string; names: Map<string, string> };

function Settings({
  name,
  definition,
  value,
  change,
  custom,
}: {
  name: string;
  definition: AtlasDefinition;
  value: ComparisonView;
  change: (next: ComparisonView) => void;
  custom: boolean;
}) {
  const { at, branch, chapter, through, rehearsal } = value;
  const summary = [
    Number.isFinite(at) ? at : '…',
    branch,
    chapter !== undefined && m.atlas_reader_chapter({ chapter }),
    through === undefined ? m.atlas_worldcompare_full() : through !== at && m.atlas_reader_through({ date: through }),
    custom && rehearsal && m.studio_workspace_preview(),
  ]
    .filter((item) => item !== undefined && item !== false)
    .join(' · ');
  return (
    <NativeDisclosure
      className="rounded-lg bg-muted/50 px-3"
      label={
        <span className="flex flex-wrap gap-x-2">
          <strong>{name}</strong>
          <bdi>{summary}</bdi>
        </span>
      }
    >
      <fieldset className="grid min-w-0 gap-2" aria-label={name}>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={definition.calendar}
            min={definition.start}
            max={definition.end}
            value={at}
            change={(date) => change({ ...value, at: date!, through: through === undefined ? undefined : date })}
          />
          <NumberField
            optional
            label={m.atlas_studio_chapter()}
            min={1}
            max={1_000_000}
            value={chapter}
            change={(chapter) => change({ ...value, chapter })}
          />
        </div>
        {definition.branches.length > 0 && (
          <AtlasKeyField
            label={m.atlas_reader_branch()}
            options={definition.branches.map((label) => ({ value: label, label }))}
            value={branch}
            change={(branch) => change({ ...value, branch })}
          />
        )}
        <label className="flex min-h-11 items-center gap-2">
          <Checkbox
            checked={through === undefined}
            onCheckedChange={(full) => change({ ...value, through: full ? undefined : at })}
          />
          {m.atlas_worldcompare_full()}
        </label>
        {custom && (
          <label className="flex min-h-11 items-center gap-2">
            <Checkbox checked={rehearsal} onCheckedChange={(rehearsal) => change({ ...value, rehearsal })} />
            {m.atlas_worldcompare_replay()}
          </label>
        )}
      </fieldset>
    </NativeDisclosure>
  );
}

function Verdict({
  name,
  block,
  event,
  names,
}: {
  name: string;
  block: Block;
  event: boolean;
  names: Results['names'];
}) {
  const Icon = block ? EyeOff : Eye;
  const sheet =
    block && typeof block !== 'string' && block.kind !== 'limit' && block.owner === 'sheet' && 'key' in block.item
      ? names.get(String(block.item.key))
      : undefined;
  const text =
    block === 'layer'
      ? m.atlas_worldcompare_layer()
      : !block && !event
        ? m.editor_preferences_visible()
        : reasonText(block);
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <span className="text-xs text-muted-foreground">
          {name}
          {block ? ' · ' + m.editor_preferences_hidden() : ''}
        </span>
        <p>
          {text}
          {sheet && (
            <>
              {' '}
              · <bdi>{sheet}</bdi>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function Rows({ rows, changes, query, repair, names }: Results & { rows: Row[] }) {
  const term = query.trim().normalize('NFKC').toLowerCase();
  const matching = rows.filter(
    (row) => !term || [row.label, row.detail, row.note].join(' ').normalize('NFKC').toLowerCase().includes(term),
  );
  const changed = matching.filter((row) => !!row.before !== !!row.after);
  const shown = changes ? changed : matching;
  const { start, controls } = usePage(shown.length);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-muted-foreground">
          {m.atlas_worldcompare_count({ count: changed.length, total: matching.length })}
        </p>
        {controls}
      </div>
      {!shown.length ? (
        <p className="py-3">{matching.length ? m.atlas_worldcompare_same() : m.atlas_reader_no_results()}</p>
      ) : (
        <ol key={start} className="divide-y">
          {shown.slice(start, start + pageSize).map(({ label, detail, note, selection, before, after }) => (
            <li
              key={JSON.stringify(selection)}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,2fr)_auto] sm:gap-4"
            >
              <div className="min-w-0">
                <p className="font-semibold">
                  <bdi>{label}</bdi>
                </p>
                <p className="text-muted-foreground">
                  <bdi>{detail}</bdi>
                </p>
                {note && (
                  <p className="whitespace-pre-wrap">
                    <bdi>{note}</bdi>
                  </p>
                )}
              </div>
              <div className="col-span-2 grid min-w-0 grid-cols-2 gap-2 sm:col-span-1 sm:gap-4">
                <Verdict name={m.collection_review_before()} block={before} event={!!selection.event} names={names} />
                <Verdict name={m.collection_review_after()} block={after} event={!!selection.event} names={names} />
              </div>
              <Button
                className="ui-control-sm justify-self-start max-sm:col-start-2 max-sm:row-start-1"
                variant="outline"
                size="sm"
                type="button"
                onClick={() => repair(selection)}
              >
                <Pencil aria-hidden />
                {m.thread_content_edit()}
                <span className="sr-only">
                  {' '}
                  {label} · {detail}
                </span>
              </Button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function Places({
  sheet,
  scene,
  comparison,
  ...results
}: Results & { sheet: AtlasSheet; scene: PreviewScene; comparison: Compared }) {
  const active = scene.visit.sheet === sheet.key && scene.source.status !== 'idle';
  const closed = comparison.closed(sheet);
  const other = useAtlasSource(active || closed ? null : sheet.source);
  const source = active ? scene.source : other;
  if (closed) return <p role="status">{m.atlas_worldcompare_closed()}</p>;
  if (source.status === 'loading' || source.status === 'idle') return <p role="status">{m.candidate_loading()}</p>;
  if (source.status !== 'ready' || !source.data)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span role="status">
          {source.status === 'unavailable' ? m.atlas_reader_unavailable() : m.atlas_reader_failed()}
        </span>
        <Button type="button" className="ui-control-sm" variant="outline" onClick={source.retry}>
          {m.document_image_retry()}
        </Button>
      </div>
    );
  const map = source.data.map;
  const rows = comparison.markers(sheet, map).map(({ marker, number: position, before: a, after: b }): Row => {
    const layer = map.layers.find((item) => item.key === marker.layer);
    const number = m.atlas_embed_marker_number({ number: position });
    const title = layer?.spoiler && a && b ? undefined : marker.label?.trim();
    return {
      label: title ? number + ' · ' + title : number,
      detail: [results.names.get(sheet.key), layer?.label].join(' · '),
      selection: { sheet: sheet.key, marker: marker.key },
      before: a,
      after: b,
    };
  });
  return <Rows key={results.reset} rows={rows} {...results} />;
}

function Comparison({ atlas, scene, withoutPosts, repair }: Props) {
  const { definition } = atlas;
  const custom = scene.context.revealed.size > 0 || scene.visit.layers !== null;
  const [a, setA] = useState(() => {
    const fresh = comparisonStart(scene, false);
    if (!custom && scene.index.through === fresh.at && fresh.at > definition.start) {
      fresh.at -= 1;
      fresh.through = fresh.at;
    }
    return fresh;
  });
  const [b, setB] = useState(() => comparisonStart(scene, true));
  const [tab, setTab] = useState('events');
  const [sheet, select] = useState(scene.visit.sheet);
  const [query, search] = useState('');
  const [changes, filter] = useState(true);
  const options = sheetOptions(definition.sheets);
  const names = new Map(options.map((item) => [item.value, item.label]));
  const selected = definition.sheets.find((item) => item.key === sheet) ?? definition.sheets[0]!;

  const compared = compareAtlasViews(definition, scene, a, b);
  function content(comparison: Compared) {
    const results = { query, changes, names, repair, reset: JSON.stringify([tab, query, changes, a, b]) };
    if (tab === 'markers' && withoutPosts.has(selected.source.postId))
      return (
        <p role="status">
          {m.atlas_worlddesk_without()} · {m.atlas_reader_unavailable()}
        </p>
      );
    if (tab === 'markers')
      return <Places key={selected.key} {...results} scene={scene} sheet={selected} comparison={comparison} />;
    const rows: Row[] =
      tab === 'events'
        ? comparison.events().map((row) => {
            const { event } = row;
            return {
              label: eventLabel(row),
              detail: [names.get(event.sheet), event.marker, event.branch].filter(Boolean).join(' · '),
              note: event.note,
              selection: { sheet: event.sheet, marker: event.marker, event: event.key },
              before: row.before,
              after: row.after,
            };
          })
        : comparison.sheets().map(({ sheet: item, before, after }) => ({
            label: names.get(item.key)!,
            detail: item.parent ? names.get(item.parent)! : m.atlas_studio_sheet(),
            selection: { sheet: item.key },
            before,
            after,
          }));
    return <Rows key={results.reset} rows={rows} {...results} />;
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <p>{m.atlas_worldcompare_help()}</p>
      <div className="grid min-w-0 items-start gap-2 sm:grid-cols-2">
        <Settings name={m.collection_review_before()} definition={definition} value={a} change={setA} custom={custom} />
        <Settings name={m.collection_review_after()} definition={definition} value={b} change={setB} custom={custom} />
      </div>
      <Tabs
        value={tab}
        onValueChange={(next) => {
          setTab(next);
          search('');
        }}
      >
        <TabsList aria-label={m.atlas_worldcompare_title()} className="w-full group-data-horizontal/tabs:h-auto">
          <TabsTrigger className="ui-control" value="events">
            {m.geography_events()}
          </TabsTrigger>
          <TabsTrigger className="ui-control" value="sheets">
            {m.atlas_studio_sheets()}
          </TabsTrigger>
          <TabsTrigger className="ui-control" value="markers">
            {m.subject_map_markers()}
          </TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="grid min-w-0 gap-3">
          {tab === 'markers' && (
            <AtlasKeyField
              label={m.atlas_studio_sheet()}
              options={options}
              value={selected.key}
              change={(key) => key && select(key)}
            />
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <Input
              aria-label={m.nav_search()}
              placeholder={m.nav_search()}
              type="search"
              className="min-w-0 flex-1 basis-44"
              value={query}
              onChange={(e) => search(e.currentTarget.value)}
            />
            <label className="flex min-h-11 items-center gap-2">
              <Checkbox checked={changes} onCheckedChange={filter} />
              {m.atlas_worldcompare_changes()}
            </label>
          </div>
          {compared ? (
            <div className="grid min-w-0 gap-2">{content(compared)}</div>
          ) : (
            <p role="alert">{m.atlas_worldcompare_invalid({ start: definition.start, end: definition.end })}</p>
          )}
        </TabsContent>
      </Tabs>
      <p className="text-muted-foreground">{m.atlas_world_disclosure()}</p>
    </div>
  );
}

export function CompareViews(props: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Dialog>
      <DialogTrigger
        ref={trigger}
        render={<Button type="button" variant="outline" className="ui-control-sm" size="sm" />}
      >
        <ArrowLeftRight aria-hidden />
        {m.atlas_worldcompare_title()}
      </DialogTrigger>
      <DialogContent
        initialFocus={title}
        finalFocus={() => (trigger.current?.isConnected ? trigger.current : false)}
        className={previewDialog}
      >
        <DialogTitle ref={title} tabIndex={-1} className={previewTitle + ' outline-none'}>
          {m.atlas_worldcompare_title()} · <bdi>{props.atlas.title}</bdi>
        </DialogTitle>
        <Comparison {...props} />
      </DialogContent>
    </Dialog>
  );
}
