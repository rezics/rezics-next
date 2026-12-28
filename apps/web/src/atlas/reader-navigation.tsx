import { Menu } from '@rezics/ui/menu';
import type { AtlasDefinition, AtlasEvent, AtlasSheet, AtlasWindow } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Slider } from '@rezics/ui/shadcn/slider';
import { ArrowLeft, ChevronRight, Clock3, EyeOff, MapPin, SkipBack, SkipForward } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Visit, atlasIndex } from './reader-model';

export const action = 'ui-control-sm';
export const sheetName = (sheet: AtlasSheet) => (sheet.floor ? sheet.title + ' · ' + sheet.floor : sheet.title);
type Reveal = (item: AtlasWindow) => void;
export type Navigation = {
  index: ReturnType<typeof atlasIndex>;
  visit: Visit;
  openSheet: (key: string, via?: string) => void;
  openEvent: (event: AtlasEvent, origin?: 'place') => void;
  reveal: Reveal;
};

export function RevealButton({ item, label, reveal }: { item: AtlasWindow; label: string; reveal: Reveal }) {
  return (
    <Button type="button" size="sm" className={action} variant="outline" onClick={() => reveal(item)}>
      <EyeOff aria-hidden />
      {item.spoiler ? <>{m.editor_behavior_spoiler()} · </> : null}
      {label}
      {item.chapter !== undefined ? <> · {m.atlas_reader_chapter({ chapter: item.chapter })}</> : null}
      {item.choice ? <> · {m.atlas_reader_choice()}</> : null}
    </Button>
  );
}

function Picker({
  label,
  items,
  value,
  change,
}: {
  label: string;
  items: { value: string; label: string }[];
  value?: string | undefined;
  change: (value: string) => void;
}) {
  return (
    <Select
      items={items}
      value={value ?? null}
      onValueChange={(next) => {
        if (next && next !== value) change(next);
      }}
    >
      <SelectTrigger aria-label={label} className="h-auto min-h-11 min-w-0 max-w-full">
        {value ? <span className="hidden text-muted-foreground sm:inline">{label}</span> : null}
        <SelectValue placeholder={label} className="min-w-0 whitespace-normal text-start wrap-anywhere" />
      </SelectTrigger>
      <SelectContent align="start">
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              <bdi className="min-w-0 whitespace-normal wrap-anywhere">{item.label}</bdi>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function SheetNavigation({
  visit,
  index,
  openSheet,
  back,
  parent,
}: Pick<Navigation, 'visit' | 'index' | 'openSheet'> & {
  back: (() => void) | undefined;
  parent: (key: string) => void;
}) {
  const current = index.available.find((sheet) => sheet.key === visit.sheet);
  const path =
    index.paths
      .get(visit.sheet)
      ?.slice(0, -1)
      .filter((item) => index.visible.includes(item)) ?? [];
  const open = current && index.visible.includes(current) ? current : null;
  const children = open ? index.visible.filter((sheet) => sheet.parent === open.key) : [];
  const floors = open ? index.visible.filter((sheet) => sheet.floor && sheet.parent === open.parent) : [];
  const items = index.available.map((sheet, i) => ({
    value: sheet.key,
    label: index.gates.get(sheet.key) ? m.atlas_reader_hidden_sheet({ number: i + 1 }) : sheetName(sheet),
  }));
  if (!back && !path.length && index.sheets.size < 2) return null;
  return (
    <nav aria-label={m.atlas_reader_sheets()} className="flex min-w-0 flex-wrap items-center gap-1.5">
      {back ? (
        <Button type="button" className={action} size="sm" variant="outline" onClick={back}>
          <ArrowLeft aria-hidden />
          {m.atlas_reader_back()}
        </Button>
      ) : null}
      {path.map((sheet) => (
        <Button
          type="button"
          key={sheet.key}
          className={action}
          size="sm"
          variant="ghost"
          onClick={() => parent(sheet.key)}
        >
          <bdi>{sheetName(sheet)}</bdi>
          <ChevronRight aria-hidden />
        </Button>
      ))}
      {items.length && index.sheets.size > 1 ? (
        <Picker label={m.atlas_reader_sheets()} items={items} value={current?.key} change={openSheet} />
      ) : null}
      {children.length ? (
        <Picker
          label={m.atlas_reader_inside()}
          items={children.map((sheet) => ({ value: sheet.key, label: sheetName(sheet) }))}
          change={openSheet}
        />
      ) : null}
      {floors.some((item) => item !== current) ? (
        <Picker
          label={m.atlas_reader_floor()}
          value={open?.floor ? open.key : undefined}
          items={floors.map((sheet) => ({ value: sheet.key, label: sheet.floor! + ' · ' + sheet.title }))}
          change={openSheet}
        />
      ) : null}
    </nav>
  );
}

export function EventLink({
  event,
  sheet,
  active,
  onOpen,
  author,
  place,
}: {
  place?: boolean;
  author?: { label: string; sheet: string };
  event: AtlasEvent;
  sheet?: AtlasSheet | undefined;
  active: boolean;
  onOpen: (event: AtlasEvent) => void;
}) {
  return (
    <Button
      type="button"
      className={action + ' w-full justify-start gap-2 rounded-lg px-2 text-start'}
      variant={active ? 'secondary' : 'ghost'}
      size="sm"
      data-place-event={place ? event.key : undefined}
      aria-current={active ? 'step' : undefined}
      onClick={() => onOpen(event)}
    >
      {!author && (
        <span
          className={
            'shrink-0 text-xs tabular-nums text-muted-foreground' + (place ? ' order-last max-w-[30%] text-end' : '')
          }
        >
          {event.at ?? m.footprint_undated()}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <bdi>{author?.label ?? (event.title || m.library_collection_title())}</bdi>
        {sheet ? (
          <span className="block text-xs font-normal text-muted-foreground">
            {author?.sheet ?? sheetName(sheet)}
            {author && event.branch ? (
              <>
                {' '}
                · <bdi>{event.branch}</bdi>
              </>
            ) : null}
          </span>
        ) : null}
      </span>
      {event.marker && !place ? <MapPin aria-hidden /> : null}
    </Button>
  );
}

const fold = (text: string) => text.trim().normalize('NFKC').toLowerCase();

function Timeline({ visit, index, openSheet, openEvent, reveal }: Navigation) {
  const [query, setQuery] = useState('');
  const term = fold(query);
  const matches = (sheet: AtlasSheet) => fold(sheetName(sheet)).includes(term);
  const sheets = term || !index.events.length ? index.visible.filter(matches) : [];
  const events = index.events.filter(
    (event) =>
      !term ||
      fold(event.title).includes(term) ||
      (event.note && fold(event.note).includes(term)) ||
      fold(String(event.at ?? m.footprint_undated())).includes(term) ||
      matches(index.sheets.get(event.sheet)!),
  );
  return (
    <>
      <Input
        type="search"
        className="col-start-2 min-w-0 text-ellipsis placeholder:text-sm"
        aria-label={m.atlas_reader_search()}
        placeholder={m.atlas_reader_search()}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
      />
      <div className="col-span-full mt-1 max-h-64 overflow-auto sm:col-start-2">
        {sheets.map((sheet) => (
          <Button
            key={sheet.key}
            type="button"
            size="sm"
            variant="ghost"
            className={action + ' w-full justify-start text-start'}
            onClick={() => openSheet(sheet.key)}
          >
            <bdi>{sheetName(sheet)}</bdi>
            <ChevronRight aria-hidden />
          </Button>
        ))}
        {events.map((event) => (
          <EventLink
            key={event.key}
            event={event}
            sheet={index.sheets.get(event.sheet)}
            active={event.key === visit.event}
            onOpen={openEvent}
          />
        ))}
        {!term
          ? index.concealed.map((item, i) => (
              <RevealButton
                key={item.key}
                item={item}
                label={m.atlas_reader_reveal_event({ number: i + 1 })}
                reveal={() => {
                  reveal(item);
                  openEvent(item);
                }}
              />
            ))
          : null}
        {!sheets.length && !events.length && (term || !index.concealed.length) ? (
          <p role="status" className="py-2 text-muted-foreground">
            {m.atlas_reader_no_results()}
          </p>
        ) : null}
      </div>
    </>
  );
}

export function AtlasCalendar({
  definition,
  setTime,
  limitTimeline,
  showFull,
  restoreShared,
  ...navigation
}: Navigation & {
  definition: AtlasDefinition;
  setTime: (at: number, branch: string | undefined) => void;
  limitTimeline: () => void;
  showFull: () => void;
  restoreShared: (() => void) | undefined;
}) {
  const id = useId();
  const { start, calendar, branches } = definition;
  const { visit, index, openEvent } = navigation;
  const end = index.through ?? definition.end;
  const { at, branch } = visit;
  const active = index.events.findIndex((item) => item.key === visit.event);
  const previous =
    active >= 0 ? index.events[active - 1] : index.events.findLast((item) => item.at !== null && item.at < at);
  const next = active >= 0 ? index.events[active + 1] : index.events.find((item) => item.at === null || item.at >= at);
  const change = (value: number) => {
    if (value !== at && Number.isInteger(value) && value >= start && value <= end) setTime(value, branch);
  };
  const controls = (
    <>
      {index.through !== undefined ? (
        <span className="text-muted-foreground">{m.atlas_reader_through({ date: index.through })}</span>
      ) : null}
      {index.through !== undefined || definition.events.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={action}
          onClick={index.through !== undefined ? showFull : limitTimeline}
        >
          {index.through !== undefined ? m.atlas_reader_full_timeline() : m.atlas_reader_limit()}
        </Button>
      ) : null}
      {restoreShared ? (
        <Button type="button" variant="outline" size="sm" className={action} onClick={restoreShared}>
          {m.atlas_reader_return_shared()}
        </Button>
      ) : null}
    </>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Menu
        title={m.atlas_reader_timeline()}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm h-auto min-w-0 max-w-full px-1 whitespace-normal"
            title={m.atlas_reader_timeline()}
          >
            <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 text-start">
              <Clock3 aria-hidden className="size-4" />
              <span>{m.footprint_timeline()}</span>
              <span className="text-muted-foreground tabular-nums">
                <bdi>{calendar}</bdi> {at}
                {branch && (
                  <>
                    {' '}
                    · <bdi>{branch}</bdi>
                  </>
                )}
              </span>
            </span>
          </Button>
        }
        content={(close) => (
          <div className="min-w-0 space-y-2 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {branches.length ? (
                <Picker
                  label={m.atlas_reader_branch()}
                  items={branches.map((value) => ({ value, label: value }))}
                  value={branch}
                  change={(value) => setTime(at, value)}
                />
              ) : null}
              <span id={id} className="min-w-0 font-medium wrap-anywhere">
                {calendar}
              </span>
              {start === end ? (
                <span className="tabular-nums">{at}</span>
              ) : (
                <>
                  <Input
                    key={at}
                    type="number"
                    step={1}
                    min={start}
                    max={end}
                    defaultValue={at}
                    className="w-28 max-w-full tabular-nums"
                    aria-labelledby={id}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      const input = e.currentTarget;
                      change(input.valueAsNumber);
                      input.value = String(at);
                    }}
                  />
                  <div className="flex min-w-0 basis-36 grow items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    {start}
                    <Slider
                      className="min-w-12 flex-1 py-3"
                      min={start}
                      max={end}
                      step={1}
                      value={[at]}
                      thumbProps={{ 'aria-labelledby': id }}
                      onValueChange={(v) => change(Array.isArray(v) ? v[0]! : v)}
                    />
                    {end}
                  </div>
                </>
              )}
            </div>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2">
              {index.events.length ? (
                <div className="flex gap-1">
                  <Button
                    className="ui-touch-target"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={m.atlas_reader_previous()}
                    title={m.atlas_reader_previous()}
                    disabled={!previous}
                    onClick={() => {
                      if (previous) {
                        close();
                        openEvent(previous);
                      }
                    }}
                  >
                    <SkipBack aria-hidden />
                  </Button>
                  <Button
                    className="ui-touch-target"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={m.atlas_reader_next()}
                    title={m.atlas_reader_next()}
                    disabled={!next}
                    onClick={() => {
                      if (next) {
                        close();
                        openEvent(next);
                      }
                    }}
                  >
                    <SkipForward aria-hidden />
                  </Button>
                </div>
              ) : null}
              {definition.events.length > 0 || definition.sheets.length > 1 ? (
                <Timeline
                  {...navigation}
                  openSheet={(key) => {
                    close();
                    navigation.openSheet(key);
                  }}
                  openEvent={(event) => {
                    close();
                    openEvent(event);
                  }}
                />
              ) : null}
            </div>
          </div>
        )}
      />
      {controls}
    </div>
  );
}
