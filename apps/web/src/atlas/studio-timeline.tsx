import type { AtlasDefinition, AtlasEvent, AtlasSheet } from '@rezics/document/atlas';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ArrowLeft, MapPin, MapPinCheckInside } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { pageSize, usePage } from './exploration-row';
import { subjectChronology } from './studio-chronology';
import { eventLabel, sheetOptions, type Option } from './studio-fields';
import { unavailableMarker, useMarkerChoices } from './studio-markers';
import { useAtlasSource } from './sources';

type Row = ReturnType<typeof subjectChronology>[number];
type Entry = ReturnType<Row['peers']>[number];
type Action = { edit: (event: AtlasEvent) => void };
type Active = { selected: string; activeSheet: string; markers: Option[] };
type SceneProps = Action & Active & { names: Map<string, string>; sheets: Map<string, AtlasSheet>; branches: boolean };

function OtherPlace({ sheet, marker }: { sheet: AtlasSheet; marker: string }) {
  const result = useAtlasSource(sheet.source);
  const map = result.status === 'ready' ? result.data?.map : undefined;
  const { choices, records, markers } = useMarkerChoices(sheet, map, false, marker);
  if (result.status === 'loading' || result.status === 'idle')
    return <span role="status">{m.candidate_loading()}</span>;
  const subject = markers[0]?.subjectId;
  const retry = !map ? result.retry : subject && records.error(subject) ? records.retry : undefined;
  return (
    <span>
      <bdi>{choices[0]?.label ?? unavailableMarker(marker)}</bdi>
      {retry && (
        <Button className="ui-control-sm" type="button" size="sm" variant="ghost" onClick={retry}>
          {m.board_directory_retry()}
        </Button>
      )}
    </span>
  );
}

function Scene({
  row,
  names,
  sheets,
  branches,
  markers,
  activeSheet,
  inspect,
  expanded,
}: SceneProps & {
  row: Entry;
  inspect?: (key: string | undefined) => void;
  expanded?: boolean;
}) {
  const { event, branch, from, until } = row;
  return (
    <div className="grid min-w-0 flex-1 content-start gap-1 wrap-anywhere">
      <p className="font-semibold">
        <bdi>{eventLabel(row)}</bdi>
      </p>
      <p className="text-muted-foreground">
        <bdi>{names.get(event.sheet)}</bdi>
        {branches && (
          <>
            {' '}
            · <bdi>{branch ?? m.atlas_studio_all()}</bdi>
          </>
        )}
      </p>
      <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        {!event.marker ? (
          m.atlas_studio_whole_sheet()
        ) : (
          <>
            <MapPin className="size-4 shrink-0" aria-hidden />
            {event.sheet === activeSheet ? (
              <bdi>
                {markers.find((option) => option.value === event.marker)?.label ?? unavailableMarker(event.marker)}
              </bdi>
            ) : inspect ? (
              <div className="grid min-w-0 justify-items-start">
                <Button
                  type="button"
                  size="sm"
                  className="ui-control-sm h-auto px-0 whitespace-normal"
                  variant="link"
                  aria-expanded={expanded}
                  onClick={() => inspect(expanded ? undefined : event.key)}
                >
                  {m.atlas_studio_marker()}
                  <span className="sr-only">
                    {' '}
                    {eventLabel(row)} · {names.get(event.sheet)}
                  </span>
                </Button>
                {expanded && <OtherPlace sheet={sheets.get(event.sheet)!} marker={event.marker} />}
              </div>
            ) : (
              <OtherPlace sheet={sheets.get(event.sheet)!} marker={event.marker} />
            )}
          </>
        )}
      </div>
      {event.at === null && (
        <p className="text-muted-foreground">
          {m.atlas_studio_from()} {from} · {m.atlas_studio_until()} {until}
        </p>
      )}
      {event.note && (
        <p dir="auto" className="whitespace-pre-wrap">
          {event.note}
        </p>
      )}
    </div>
  );
}

function Edit({ row, edit, names }: Pick<SceneProps, 'edit' | 'names'> & { row: Entry }) {
  return (
    <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => edit(row.event)}>
      {m.thread_content_edit()}
      <span className="sr-only">
        {' '}
        {eventLabel(row)} · {names.get(row.event.sheet)}
      </span>
    </Button>
  );
}

function Comparison({ row, back, ...props }: SceneProps & { row: Row; back: () => void }) {
  const [index, move] = useState(0);
  const peers = row.peers();
  const previous = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    previous.current?.focus();
  }, []);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" ref={previous} onClick={back} className="ui-control me-auto">
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {m.atlas_reader_back()}
        </Button>
        {peers.length > 1 && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm aria-disabled:opacity-50"
              focusableWhenDisabled
              disabled={!index}
              onClick={() => move(index - 1)}
            >
              {m.library_my_logs_previous()}
            </Button>
            <span role="status">
              {index + 1} / {peers.length}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ui-control-sm aria-disabled:opacity-50"
              focusableWhenDisabled
              disabled={index === peers.length - 1}
              onClick={() => move(index + 1)}
            >
              {m.library_my_logs_next()}
            </Button>
          </>
        )}
      </div>
      <div className="grid min-w-0 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {[row, peers[index]!].map((scene) => (
          <div key={scene.event.key} className="grid min-w-0 content-start justify-items-start gap-3 p-3">
            <Scene {...props} row={scene} />
            <Edit names={props.names} edit={props.edit} row={scene} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Events({ definition, id, ...props }: Action & Active & { definition: AtlasDefinition; id: string }) {
  const rows = subjectChronology(definition, id);
  const conflicts = rows.filter((row) => row.matches);
  const [only, filter] = useState(!!conflicts.length);
  const [compare, show] = useState<Row | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!compare) trigger.current?.focus();
  }, [compare]);
  const scene = {
    ...props,
    branches: !!definition.branches.length,
    sheets: new Map(definition.sheets.map((sheet) => [sheet.key, sheet])),
    names: new Map(sheetOptions(definition.sheets).map(({ value, label }) => [value, label])),
  };
  return (
    <div className="min-w-0 text-sm">
      {compare && <Comparison {...scene} row={compare} back={() => show(null)} />}
      <div hidden={!!compare}>
        <div className="grid min-w-0 gap-2">
          {rows.length === 1 ? (
            <p role="status">{m.atlas_chronology_alone()}</p>
          ) : (
            <>
              <p>{m.atlas_chronology_rule()}</p>
              {conflicts.length ? (
                <label className="flex min-h-11 items-center gap-2">
                  <Checkbox checked={only} onCheckedChange={filter} />
                  {m.atlas_chronology_filter()} · {conflicts.length}/{rows.length}
                </label>
              ) : (
                <p role="status" className="flex items-center gap-1.5">
                  <MapPinCheckInside aria-hidden className="size-4 shrink-0" />
                  {m.atlas_chronology_none()}
                </p>
              )}
            </>
          )}
          <Scenes
            key={String(only)}
            {...scene}
            rows={only ? conflicts : rows}
            compare={(row, button) => {
              trigger.current = button;
              show(row);
            }}
          />
        </div>
      </div>
    </div>
  );
}

function Scenes({
  rows,
  compare,
  ...props
}: SceneProps & { rows: Row[]; compare: (row: Row, button: HTMLButtonElement) => void }) {
  const { controls, start } = usePage(rows.length);
  const [inspected, inspect] = useState<string>();
  return (
    <>
      {controls}
      <ol key={start} className="max-h-[48dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
        {rows.slice(start, start + pageSize).map((row) => (
          <li
            key={row.event.key}
            aria-current={props.selected === row.event.key ? 'step' : undefined}
            className="grid min-w-0 gap-1 rounded-lg px-2 py-3 aria-[current=step]:bg-muted"
          >
            <div className="flex min-w-0 items-start gap-3">
              <Scene {...props} row={row} inspect={inspect} expanded={row.event.key === inspected} />
              <Edit names={props.names} edit={props.edit} row={row} />
            </div>
            {row.matches > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ui-control-sm h-auto min-w-0 justify-self-start whitespace-normal"
                onClick={(e) => {
                  inspect(undefined);
                  compare(row, e.currentTarget);
                }}
              >
                <MapPin aria-hidden />
                {m.atlas_chronology_compare()} · {row.matches}
                <span className="sr-only">
                  {' '}
                  {eventLabel(row)} · {props.names.get(row.event.sheet)}
                </span>
              </Button>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

export function SubjectChronology({
  definition,
  markers,
  selected,
  close,
  finalFocus,
  edit,
}: Action & {
  definition: AtlasDefinition | null;
  markers: Option[];
  selected: string | undefined;
  close: () => void;
  finalFocus: () => HTMLElement | false;
}) {
  const current = definition?.events.find((event) => event.key === selected);
  const id = current?.subjectId;
  const subject = usePreviews(id ? [id] : []).get(id);
  return (
    <ResponsiveDialog
      open={!!definition}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={m.atlas_chronology_title()}
      description={
        <>
          <bdi>{subject?.title ?? id}</bdi> · <bdi>{definition?.calendar}</bdi>
        </>
      }
      closeLabel={m.post_sections_close()}
      finalFocus={finalFocus}
      onOpenChangeComplete={(open) => {
        const target = !open && finalFocus();
        if (target) target.scrollIntoView({ block: 'center' });
      }}
      className="sm:max-w-2xl"
    >
      {definition && current && id && (
        <Events
          definition={definition}
          activeSheet={current.sheet}
          markers={markers}
          selected={current.key}
          id={id}
          edit={edit}
        />
      )}
    </ResponsiveDialog>
  );
}
