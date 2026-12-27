import type { AtlasDefinition, AtlasEvent } from '@rezics/document/atlas';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { MapPin, MapPinCheckInside } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { pageSize, usePage } from './exploration-row';
import { subjectChronology } from './studio-chronology';
import { sheetOptions } from './studio-fields';

type Rows = ReturnType<typeof subjectChronology>;
type Props = {
  definition: AtlasDefinition;
  current: AtlasEvent;
  edit: (event: AtlasEvent) => void;
};

function Scenes({ rows, definition, current, edit }: Props & { rows: Rows }) {
  const { controls, start } = usePage(rows.length);
  const names = new Map(sheetOptions(definition.sheets).map(({ value, label }) => [value, label]));
  return (
    <>
      {controls}
      <ol key={start} className="max-h-[48dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
        {rows.slice(start, start + pageSize).map(({ event, branch, number, from, until, peer }) => {
          const active = current.key === event.key;
          return (
            <li
              key={event.key}
              aria-current={active ? 'step' : undefined}
              className="flex min-w-0 items-start gap-2 rounded-lg px-2 py-3 aria-current:bg-muted"
            >
              <div className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                <p className="font-semibold">
                  <span className="me-2 tabular-nums">{event.at ?? m.footprint_undated()}</span>
                  <bdi>{event.title}</bdi>
                </p>
                <p className="text-muted-foreground">
                  <bdi>{names.get(event.sheet)}</bdi> · <bdi>{event.marker ?? m.atlas_studio_whole_sheet()}</bdi>
                  {definition.branches.length > 0 && (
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
                {peer && (
                  <p className="flex items-start gap-1.5 font-medium">
                    <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      {m.atlas_chronology_compare({ number: peer.number })} · <bdi>{peer.event.title}</bdi>
                    </span>
                  </p>
                )}
              </div>
              <div className="grid justify-items-center gap-1">
                <span className="text-xs text-muted-foreground">#{number}</span>
                <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => edit(event)}>
                  {m.thread_content_edit()}
                  <span className="sr-only">
                    {' '}
                    #{number} {event.title}
                  </span>
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

export function SubjectChronology({ close, ...props }: Props & { close: () => void }) {
  const { definition, current } = props;
  const id = current.subjectId!;
  const subject = usePreviews([id]).get(id);
  const rows = subjectChronology(definition, id);
  const conflicts = rows.filter((row) => row.peer);
  const [only, filter] = useState(!!conflicts.length);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={m.atlas_chronology_title()}
      description={
        <>
          <bdi>{subject?.title ?? id}</bdi> · <bdi>{definition.calendar}</bdi> · {rows.length}
        </>
      }
      closeLabel={m.post_sections_close()}
      finalFocus={() => false}
      className="sm:max-w-2xl"
    >
      <div className="grid min-w-0 gap-2 text-sm">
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
        <Scenes key={String(only)} {...props} rows={only ? conflicts : rows} />
      </div>
    </ResponsiveDialog>
  );
}
