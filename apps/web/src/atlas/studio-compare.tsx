import type { AtlasDefinition, AtlasDetail, AtlasSheet } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ArrowLeftRight, Eye, EyeOff, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { previewDialog, previewTitle } from './gallery-parts';
import type { PreviewScene } from './reader';
import type { TimelineBlock } from './reader-model';
import { useAtlasSource } from './sources';
import { studioEvents } from './studio-chronology';
import {
  comparisonIndex,
  comparisonStart,
  validComparison,
  type ComparisonIndex,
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
type Pair = { before: ComparisonIndex; after: ComparisonIndex };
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
        <span className="text-xs text-muted-foreground">{name}</span>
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
              className="grid min-w-0 grid-cols-2 items-start gap-2 py-3 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_auto] sm:gap-4"
            >
              <div className="col-span-2 min-w-0 sm:col-span-1">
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
              <Verdict name={m.collection_review_before()} block={before} event={!!selection.event} names={names} />
              <Verdict name={m.collection_review_after()} block={after} event={!!selection.event} names={names} />
              <Button
                className="ui-control-sm justify-self-start"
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
  before,
  after,
  ...results
}: Pair & Results & { sheet: AtlasSheet; scene: PreviewScene }) {
  const active = scene.visit.sheet === sheet.key && scene.source.status !== 'idle';
  const closed = before.drawingBlock(sheet) && after.drawingBlock(sheet);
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
  const left = before.markers(sheet, map),
    right = after.markers(sheet, map);
  const rows = map.markers.map((marker, i): Row => {
    const a = left(marker),
      b = right(marker);
    const layer = map.layers.find((item) => item.key === marker.layer);
    const number = m.atlas_embed_marker_number({ number: i + 1 });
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

  const valid = validComparison(a, definition) && validComparison(b, definition);
  function content() {
    const before = comparisonIndex(definition, scene, a);
    const after = comparisonIndex(definition, scene, b);
    const results = { query, changes, names, repair, reset: JSON.stringify([tab, query, changes, a, b]) };
    if (tab === 'markers' && withoutPosts.has(selected.source.postId))
      return (
        <p role="status">
          {m.atlas_worlddesk_without()} · {m.atlas_reader_unavailable()}
        </p>
      );
    if (tab === 'markers')
      return <Places key={selected.key} {...results} scene={scene} sheet={selected} before={before} after={after} />;
    const rows: Row[] =
      tab === 'events'
        ? studioEvents(definition.events).map((row) => {
            const { event } = row;
            return {
              label: eventLabel(row),
              detail: [names.get(event.sheet), event.marker, event.branch].filter(Boolean).join(' · '),
              note: event.note,
              selection: { sheet: event.sheet, marker: event.marker, event: event.key },
              before: before.index.blocked(event),
              after: after.index.blocked(event),
            };
          })
        : definition.sheets.map((item) => ({
            label: names.get(item.key)!,
            detail: item.parent ? names.get(item.parent)! : m.atlas_studio_sheet(),
            selection: { sheet: item.key },
            before: before.index.sheetBlock(item.key),
            after: after.index.sheetBlock(item.key),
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
      </Tabs>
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
      {valid ? (
        <div className="grid min-w-0 gap-2">{content()}</div>
      ) : (
        <p role="alert">{m.atlas_worldcompare_invalid({ start: definition.start, end: definition.end })}</p>
      )}
      <p className="text-muted-foreground">{m.atlas_world_disclosure()}</p>
    </div>
  );
}

export function CompareViews(props: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" className="ui-control-sm" size="sm" />}>
        <ArrowLeftRight aria-hidden />
        {m.atlas_worldcompare_title()}
      </DialogTrigger>
      <DialogContent initialFocus={title} className={previewDialog}>
        <DialogTitle ref={title} tabIndex={-1} className={previewTitle}>
          {m.atlas_worldcompare_title()} · <bdi>{props.atlas.title}</bdi>
        </DialogTitle>
        <Comparison {...props} />
      </DialogContent>
    </Dialog>
  );
}
