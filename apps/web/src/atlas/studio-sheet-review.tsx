import type { AtlasDefinition, AtlasSheet, AtlasSource, AtlasWindow } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsList, TabsContent, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { previewDialog, previewTitle } from './gallery-parts';
import { studioEvents } from './studio-chronology';
import { eventLabel, sheetOptions, type Option } from './studio-fields';
import { sameSource } from './studio-model';
import { planSheetChange, type SheetChange } from './studio-sheet-change';

export type ReviewSheet = {
  sheet: AtlasSheet;
  definition: AtlasDefinition;
  markers: Option[];
  apply: (change: SheetChange, marker?: string) => void;
};
type Replacement = { source: AtlasSource; label: string; marker: string | undefined };

function rules(item: AtlasWindow) {
  return [
    item.branch,
    item.from !== undefined && m.atlas_studio_from() + ' ' + item.from,
    item.until !== undefined && m.atlas_studio_until() + ' ' + item.until,
    item.chapter !== undefined && m.atlas_reader_chapter({ chapter: item.chapter }),
    item.spoiler && m.editor_behavior_spoiler(),
    item.choice && m.atlas_reader_choice() + ' · ' + item.choice,
  ]
    .filter(Boolean)
    .join(' · ');
}

type Row = {
  title: string;
  detail?: string | undefined;
  effect: string;
  conflict?: boolean;
  note?: string | undefined;
};

function impact({ before, after, sheet, key, conflicts }: SheetChange, markers: Option[]) {
  const names = new Map(sheetOptions(before.sheets).map((option) => [option.value, option.label]));
  const pins = new Map(markers.map((option) => [option.value, option.label]));
  const pin = (marker: string) => pins.get(marker) ?? m.atlas_studio_marker() + ' · ' + marker;
  const gates = new Map(sheet.bindings.map((binding) => [binding.marker, rules(binding)]));
  const affected = new Map(after.events.map((event) => [event.key, event]));
  const events: Row[] = studioEvents(before.events)
    .filter(({ event }) => event.sheet === sheet.key && (!key || event.marker))
    .map((row) => {
      const { event } = row;
      const next = affected.get(event.key);
      return {
        title: [eventLabel(row), rules(event)].filter(Boolean).join(' · '),
        note: event.note,
        detail: event.marker ? [pin(event.marker), gates.get(event.marker)].filter(Boolean).join(' · ') : undefined,
        effect: next
          ? [m.atlas_studio_whole_sheet(), rules(next)].filter(Boolean).join(' · ')
          : m.atlas_studio_remove_event(),
        conflict: conflicts.has(event),
      };
    });
  const bindings: Row[] = sheet.bindings.map((binding) => ({
    title: pin(binding.marker),
    detail: [
      rules(binding),
      binding.to && '→ ' + names.get(binding.to),
      binding.target && m.atlas_studio_target() + ' · ' + binding.target,
    ]
      .filter(Boolean)
      .join(' · '),
    effect: m.atlas_studio_reset_marker(),
  }));
  const links: Row[] = [];
  const remaining = new Map(after.sheets.map((item) => [item.key, item]));
  for (const item of before.sheets) {
    if (item.key === sheet.key) continue;
    const incoming = item.bindings.filter((binding) => binding.to === sheet.key);
    const child = item.parent === sheet.key;
    if (!incoming.length && !child) continue;
    const next = remaining.get(item.key)!;
    links.push({
      title: names.get(item.key)!,
      detail: [
        incoming.length && m.atlas_change_links({ count: incoming.length }),
        child && m.atlas_studio_parent() + ' · ' + names.get(sheet.key),
        child && rules(item),
      ]
        .filter(Boolean)
        .join(' · '),
      effect: key
        ? m.atlas_change_redirect()
        : [
            incoming.length && m.atlas_change_unlink(),
            child && (next.parent ? names.get(next.parent) : m.atlas_studio_root()),
            child && rules(next),
          ]
            .filter(Boolean)
            .join(' · '),
      conflict: conflicts.has(item),
    });
  }
  return {
    groups: [
      { key: 'events', label: m.geography_events(), rows: events },
      { key: 'markers', label: m.subject_map_markers(), rows: bindings },
      { key: 'sheets', label: m.atlas_studio_sheets(), rows: links },
    ],
  };
}

function Results({ rows }: { rows: Row[] }) {
  const { start, controls } = usePage(rows.length);
  if (!rows.length) return <p role="status">{m.atlas_reader_no_results()}</p>;
  return (
    <>
      {controls}
      <ol className="divide-y" key={start}>
        {rows.slice(start, start + pageSize).map((row, i) => (
          <li key={i} className="grid gap-1 py-2 sm:grid-cols-2 sm:gap-4">
            <div>
              <p className="font-medium">
                <bdi>{row.title}</bdi>
              </p>
              {row.detail && (
                <p className="text-muted-foreground">
                  <bdi>{row.detail}</bdi>
                </p>
              )}
              {row.note && (
                <p className="line-clamp-2">
                  <bdi>{row.note}</bdi>
                </p>
              )}
            </div>
            {row.conflict ? (
              <p className="text-destructive">{m.atlas_change_conflict()}</p>
            ) : (
              <p>
                → <bdi>{row.effect}</bdi>
              </p>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function ImpactList({ change, markers }: { change: SheetChange; markers: Option[] }) {
  const { groups } = useMemo(() => impact(change, markers), [change, markers]);
  const [tab, select] = useState(
    () =>
      groups.find((group) => group.rows.some((row) => row.conflict))?.key ??
      groups.find((group) => group.rows.length)?.key ??
      'events',
  );
  const [query, search] = useState('');
  const current = groups.find((group) => group.key === tab)!;
  const term = query.trim().normalize('NFKC').toLowerCase();
  const rows = current.rows
    .filter(
      (row) =>
        !term || [row.title, row.detail, row.note, row.effect].join(' ').normalize('NFKC').toLowerCase().includes(term),
    )
    .sort((a, b) => Number(!!b.conflict) - Number(!!a.conflict));
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        select(value);
        search('');
      }}
    >
      <TabsList aria-label={m.atlas_change_review()} className="w-full flex-wrap group-data-horizontal/tabs:h-auto">
        {groups.map((group) => (
          <TabsTrigger className="ui-control px-2" value={group.key} key={group.key}>
            {group.label} · {group.rows.length}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent className="grid min-w-0 gap-2" value={tab}>
        {current.rows.length > 0 && (
          <Input
            type="search"
            aria-label={m.nav_search()}
            placeholder={m.nav_search()}
            value={query}
            onChange={(e) => search(e.currentTarget.value)}
          />
        )}
        <Results key={JSON.stringify([tab, term])} rows={rows} />
      </TabsContent>
    </Tabs>
  );
}

export function SheetChangeDialog({ review, replacement }: { review: ReviewSheet; replacement?: Replacement }) {
  const { definition, sheet, markers, apply } = review;
  const [change, set] = useState<SheetChange>();
  const title = useRef<HTMLHeadingElement>(null);
  const action = replacement ? m.atlas_studio_replace() : m.atlas_studio_remove_sheet();
  const name = sheetOptions(definition.sheets).find((item) => item.value === sheet.key)?.label;
  return (
    <Dialog
      open={!!change}
      onOpenChange={(open) => set(open ? planSheetChange(definition, sheet, replacement?.source) : undefined)}
    >
      <DialogTrigger
        disabled={!!replacement && sameSource(sheet.source, replacement.source)}
        render={
          <Button
            type="button"
            size="sm"
            className={replacement ? 'ui-control-sm' : 'ui-control-sm text-destructive'}
            variant={replacement ? 'secondary' : 'ghost'}
          />
        }
      >
        {replacement ? (
          <>
            {m.atlas_change_review()}
            <span className="sr-only"> · {replacement.label}</span>
          </>
        ) : (
          <>
            <Trash2 aria-hidden />
            {action}
          </>
        )}
      </DialogTrigger>
      <DialogContent initialFocus={title} className={previewDialog + ' sm:max-w-3xl wrap-anywhere'}>
        <DialogTitle ref={title} tabIndex={-1} className={previewTitle + ' outline-none'}>
          {action} · <bdi>{name}</bdi>
        </DialogTitle>
        {replacement && (
          <p className="font-medium">
            → <bdi>{replacement.label}</bdi>
          </p>
        )}
        <DialogDescription>
          {replacement ? m.atlas_change_detach() : m.atlas_studio_remove_help() + ' ' + m.atlas_change_promote()}
        </DialogDescription>
        {change && (
          <>
            {rules(sheet) && (
              <p>
                {m.atlas_studio_sheet()} · <bdi>{rules(sheet)}</bdi>
              </p>
            )}
            {change.conflicts.size > 0 && (
              <p role="alert" className="text-destructive">
                {m.atlas_change_conflict()}
              </p>
            )}
            <ImpactList change={change} markers={markers} />
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2">
              <Button className="ui-control" type="button" variant="outline" onClick={() => set(undefined)}>
                {m.action_cancel()}
              </Button>
              <Button
                type="button"
                className="ui-control"
                variant={replacement ? 'default' : 'destructive'}
                disabled={change.conflicts.size > 0 || definition !== change.before}
                onClick={() => apply(change, replacement?.marker)}
              >
                {action}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
