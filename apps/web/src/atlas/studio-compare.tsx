import type { AtlasDefinition, AtlasDetail, AtlasSheet } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ArrowLeftRight, Eye, EyeOff, Pencil, Pin, PinOff, RefreshCw, Check } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { previewDialog, previewTitle } from './gallery-parts';
import type { PreviewScene } from './reader';
import type { TimelineBlock } from './reader-model';
import { useAtlasSource } from './sources';
import {
  compareAtlasViews,
  comparisonStart,
  canRecheck,
  readerSettings,
  sameRecheck,
  type AtlasRecheck,
  type RecheckProps,
  type Comparison as Compared,
  type ComparisonView,
} from './studio-compare-model';
import type { StudioSelection } from './studio-events';
import { AtlasKeyField, eventLabel, NumberField, sheetOptions } from './studio-fields';
import { reasonText } from './studio-reasons';

type Props = RecheckProps & {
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
function identity({ event, marker, sheet }: StudioSelection) {
  return event ?? marker ?? sheet;
}

type Results = Pick<Props, 'repair'> & {
  target: string | undefined;
  clear: () => void;
  changes: boolean;
  query: string;
  reset: string;
  names: Map<string, string>;
};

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
        <p className="text-pretty">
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

function Rows({ rows, changes, query, repair, names, target, clear }: Results & { rows: Row[] }) {
  const term = query.trim().normalize('NFKC').toLowerCase();
  const matching = rows.filter(
    (row) => !term || [row.label, row.detail, row.note].join(' ').normalize('NFKC').toLowerCase().includes(term),
  );
  const changed = matching.filter((row) => !!row.before !== !!row.after);
  const shown = changes ? changed : matching;
  const selected = target ? rows.find((row) => identity(row.selection) === target) : undefined;
  const position = selected ? shown.indexOf(selected) : -1;
  const { start, controls } = usePage(shown.length, position);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-muted-foreground">
          {m.atlas_worldcompare_count({ count: changed.length, total: matching.length })}
        </p>
        {controls}
      </div>
      {target && !selected ? (
        <p role="status">{m.atlas_rehearse_removed()}</p>
      ) : selected && position < 0 ? (
        <div className="flex flex-wrap items-center gap-2" role="status">
          {m.atlas_rehearse_filtered()}
          <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={clear}>
            {m.collection_filter_clear()}
          </Button>
        </div>
      ) : null}
      {!shown.length ? (
        <p className="py-3">{matching.length ? m.atlas_worldcompare_same() : m.atlas_reader_no_results()}</p>
      ) : (
        <ol key={start} className="divide-y">
          {shown.slice(start, start + pageSize).map(({ label, detail, note, selection, before, after }) => (
            <li
              key={JSON.stringify(selection)}
              aria-current={selected?.selection === selection ? 'true' : undefined}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,2fr)_auto] sm:gap-4"
            >
              <div className="min-w-0">
                {selected?.selection === selection && (
                  <p className="text-xs font-medium">{m.atlas_rehearse_target()}</p>
                )}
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

function Comparison({
  atlas,
  scene,
  withoutPosts,
  repair,
  kept,
  keep,
  initial,
}: Props & { initial: AtlasRecheck | undefined }) {
  const { definition } = atlas;
  const custom = !initial && (scene.context.revealed.size > 0 || scene.visit.layers !== null);
  const [a, setA] = useState(() => {
    if (initial) return { ...initial.before, rehearsal: false };
    const fresh = comparisonStart(scene, false);
    if (!custom && scene.index.through === fresh.at && fresh.at > definition.start) {
      fresh.at -= 1;
      fresh.through = fresh.at;
    }
    return fresh;
  });
  const [b, setB] = useState(() => (initial ? { ...initial.after, rehearsal: false } : comparisonStart(scene, true)));
  const [tab, setTab] = useState(initial?.tab ?? 'events');
  const [sheet, select] = useState(initial?.sheet ?? scene.visit.sheet);
  const [query, search] = useState(initial?.query ?? '');
  const [changes, filter] = useState(initial?.changes ?? true);
  const resultsArea = useRef<HTMLDivElement>(null);
  const finding = useRef(false);
  useLayoutEffect(() => {
    if (!finding.current) return;
    finding.current = false;
    const item = resultsArea.current?.querySelector<HTMLElement>('li[aria-current="true"]');
    item?.querySelector('button')?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: 'nearest' });
  }, [query, changes]);
  const options = sheetOptions(definition.sheets);
  const names = new Map(options.map((item) => [item.value, item.label]));
  const selected = definition.sheets.find((item) => item.key === sheet) ?? definition.sheets[0]!;

  // An unrelated preview can have its own selected layers. A recheck always uses ordinary layers.
  const compared = compareAtlasViews(definition, initial ? { ...scene, address: {} } : scene, a, b);
  const settings: AtlasRecheck = {
    before: readerSettings(a),
    after: readerSettings(b),
    tab,
    sheet: tab === 'markers' ? selected.key : undefined,
    query,
    changes,
  };
  const temporary =
    withoutPosts.size > 0 ||
    (custom && (a.rehearsal || b.rehearsal)) ||
    (!initial &&
      settings.sheet === scene.visit.sheet &&
      (scene.address.layers !== undefined || scene.visit.requestedLayers !== undefined));
  const matches = !temporary && kept && sameRecheck(settings, kept);
  function content(comparison: Compared) {
    const results: Results = {
      query,
      changes,
      names,
      target: initial && initial.tab === tab && initial.sheet === settings.sheet ? initial.target : undefined,
      clear: () => {
        finding.current = true;
        search('');
        filter(false);
      },
      repair: (selection) => {
        if (matches) keep({ ...settings, target: identity(selection) });
        repair(selection);
      },
      reset: JSON.stringify([tab, query, changes, a, b]),
    };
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
      <p>{initial ? m.atlas_rehearse_help() : m.atlas_worldcompare_help()}</p>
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
            <Button
              type="button"
              className="ui-control-sm h-auto whitespace-normal"
              size="sm"
              variant="outline"
              focusableWhenDisabled
              disabled={!compared || temporary || !!matches}
              onClick={() => keep(settings)}
            >
              {matches ? <Check aria-hidden /> : <Pin aria-hidden />}
              {matches ? m.atlas_rehearse_kept() : kept ? m.atlas_rehearse_replace() : m.atlas_rehearse_keep()}
            </Button>
          </div>
          {temporary && (
            <p role="status" className="text-muted-foreground">
              {m.atlas_rehearse_temporary()}
            </p>
          )}
          {compared ? (
            <div ref={resultsArea} className="grid min-w-0 gap-2">
              {content(compared)}
            </div>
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
  const { kept, keep, atlas, withoutPosts } = props;
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fresh = useRef<HTMLButtonElement>(null);
  const [opening, open] = useState<AtlasRecheck | 'fresh' | null>(null);
  const stale = kept && !canRecheck(atlas.definition, kept);
  const blocked = withoutPosts.size > 0;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="ui-control-sm h-auto whitespace-normal"
        size="sm"
        ref={fresh}
        aria-haspopup="dialog"
        onClick={(e) => {
          trigger.current = e.currentTarget;
          open('fresh');
        }}
      >
        <ArrowLeftRight aria-hidden />
        {m.atlas_worldcompare_title()}
      </Button>
      {kept && (
        <div className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <Button
            type="button"
            variant="outline"
            className="ui-control-sm h-auto whitespace-normal"
            size="sm"
            disabled={stale || blocked}
            aria-haspopup="dialog"
            onClick={(e) => {
              trigger.current = e.currentTarget;
              open(kept);
            }}
          >
            <RefreshCw aria-hidden />
            {m.atlas_rehearse_again()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm h-auto whitespace-normal"
            onClick={() => {
              keep(undefined);
              fresh.current?.focus();
            }}
          >
            <PinOff aria-hidden />
            {m.atlas_rehearse_forget()}
          </Button>
          {(stale || blocked) && (
            <p className="basis-full text-muted-foreground" role="status">
              {stale ? m.atlas_rehearse_stale() : m.atlas_rehearse_blocked()}
            </p>
          )}
        </div>
      )}
      <Dialog
        open={opening !== null}
        onOpenChange={(shown) => {
          if (!shown) open(null);
        }}
      >
        <DialogContent
          initialFocus={title}
          finalFocus={() => (trigger.current?.isConnected ? trigger.current : false)}
          className={previewDialog}
        >
          <DialogTitle ref={title} tabIndex={-1} className={previewTitle + ' outline-none'}>
            {opening && opening !== 'fresh' ? m.atlas_rehearse_again() : m.atlas_worldcompare_title()} ·{' '}
            <bdi>{atlas.title}</bdi>
          </DialogTitle>
          {opening && <Comparison {...props} initial={opening === 'fresh' ? undefined : opening} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
