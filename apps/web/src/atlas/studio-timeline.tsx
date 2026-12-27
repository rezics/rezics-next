import type { AtlasDefinition, AtlasEvent } from '@rezics/document/atlas';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ArrowLeft, MapPin, MapPinCheckInside } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { pageSize, usePage } from './exploration-row';
import { subjectChronology } from './studio-chronology';
import { sheetOptions } from './studio-fields';

type Row = ReturnType<typeof subjectChronology>[number];
type Action = { edit: (event: AtlasEvent) => void };
type SceneProps = Action & { names: Map<string, string>; branches: boolean; selected: string };

function Scene({ row, names, branches }: SceneProps & { row: ReturnType<Row['peers']>[number] }) {
  const { event, number, branch, from, until } = row;
  return (
    <div className="grid min-w-0 flex-1 content-start gap-1 wrap-anywhere">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p className="min-w-0 font-semibold">
          <span className="me-2 tabular-nums">{event.at ?? m.footprint_undated()}</span> <bdi>{event.title}</bdi>
        </p>
        <span className="text-xs text-muted-foreground">#{number}</span>
      </div>
      <p className="text-muted-foreground">
        <bdi>{names.get(event.sheet)}</bdi> · <bdi>{event.marker ?? m.atlas_studio_whole_sheet()}</bdi>
        {branches && (
          <>
            {' '}
            · <bdi>{branch ?? m.atlas_studio_all()}</bdi>
          </>
        )}
      </p>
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

function Edit({ row, edit }: Action & { row: ReturnType<Row['peers']>[number] }) {
  return (
    <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => edit(row.event)}>
      {m.thread_content_edit()}
      <span className="sr-only">
        {' '}
        #{row.number} {row.event.title}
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
            <Edit edit={props.edit} row={scene} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Events({ definition, id, ...props }: Action & { definition: AtlasDefinition; id: string; selected: string }) {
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
              <Scene {...props} row={row} />
              <Edit edit={props.edit} row={row} />
            </div>
            {row.matches > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ui-control-sm h-auto min-w-0 justify-self-start whitespace-normal"
                onClick={(e) => compare(row, e.currentTarget)}
              >
                <MapPin aria-hidden />
                {m.atlas_chronology_compare()} · {row.matches}
                <span className="sr-only">
                  {' '}
                  #{row.number} {row.event.title}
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
  selected,
  close,
  finalFocus,
  edit,
}: Action & {
  definition: AtlasDefinition | null;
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
      {definition && current && id && <Events definition={definition} selected={current.key} id={id} edit={edit} />}
    </ResponsiveDialog>
  );
}
