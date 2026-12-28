import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, ListPlus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ConnectionRead } from '../pages/subject-connections-window';
import { recordingType } from './recording-reader/model';
import {
  cueKey,
  reviewCues,
  sheetLimit,
  type Credit,
  type CuePoint,
  type CueScope,
  type useCueSheet,
} from './music-sheet';

type Sheet = ReturnType<typeof useCueSheet>;
type Props = {
  scope: CueScope;
  sheet: Sheet;
  read: ConnectionRead;
  render: (credit: Credit, point: CuePoint) => ReactNode;
};

export function KeepCue({
  sheet,
  point,
  locale,
  description,
}: {
  sheet: Sheet;
  point: CuePoint;
  locale: string;
  description: string;
}) {
  const o = { locale: locale as never };
  const saved = sheet.points.find((p) => cueKey(p) === cueKey(point));
  const kept = saved?.target === point.target;
  return (
    <Button
      type="button"
      size="sm"
      className="ui-control-sm"
      variant={kept ? 'secondary' : 'ghost'}
      aria-describedby={description}
      aria-pressed={kept}
      disabled={!kept && (!!saved || sheet.points.length >= sheetLimit)}
      onClick={() => (saved ? sheet.remove(saved) : sheet.keep(point))}
    >
      {kept ? <Check aria-hidden /> : <ListPlus aria-hidden />}
      {kept ? m.music_sheet_kept({}, o) : m.music_sheet_keep({}, o)}
    </Button>
  );
}

function Review({ scope, sheet, read, render }: Props) {
  const o = { locale: scope.locale as never };
  // The enclosing reader remounts on every reader, session, disclosure or catalogue boundary.
  const [batch, check] = useState(() => ({ points: sheet.points, scope, read }));
  const [credits, setCredits] = useState<Map<string, Credit>>();
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!batch.points.length) return;
    const controller = new AbortController();
    void reviewCues(batch.points, batch.scope, batch.read, controller.signal).then((found) => {
      if (!controller.signal.aborted) setCredits(found);
    });
    return () => controller.abort();
  }, [batch]);
  const recordings = new Map<string, number>();
  const titles = new Map<string, number>();
  const missing = credits && sheet.points.some((point) => !credits.has(cueKey(point)));
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere" data-slot="cue-review">
      <div ref={status} tabIndex={-1} role="status" className="text-sm text-muted-foreground">
        {sheet.blocked && <p>{m.music_sheet_blocked({}, o)}</p>}
        {!sheet.points.length
          ? m.music_sheet_empty({}, o)
          : !credits
            ? m.subject_relation_loading({}, o)
            : sheet.points.length === sheetLimit
              ? m.music_sheet_full({}, o)
              : null}
      </div>
      {missing && (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => {
            setCredits(undefined);
            check({ points: sheet.points, scope, read });
            status.current?.focus();
          }}
        >
          {m.subject_section_retry({}, o)}
        </Button>
      )}
      {credits && (
        <ol className="divide-y divide-border">
          {sheet.points.map((point, index) => {
            const key = cueKey(point);
            const credit = credits.get(key);
            const changed = credit && credit.reading !== point.reading;
            const recording = credit && !changed && (point.inbound || credit.row.type === recordingType);
            const title = recording && (point.inbound ? credit.source.label : credit.row.title);
            const earlier = recording && recordings.get(point.target);
            const namesake = title && titles.get(title);
            if (recording && !earlier) recordings.set(point.target, index + 1);
            if (title && !namesake) titles.set(title, index + 1);
            return (
              <li key={key} className="min-w-0 py-2">
                <div className="flex items-center justify-between gap-x-3 text-sm">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                    <span className="font-medium tabular-nums">{m.music_sheet_number({ number: index + 1 }, o)}</span>
                    {earlier ? (
                      <span className="text-muted-foreground">{m.music_sheet_repeat({ number: earlier }, o)}</span>
                    ) : namesake ? (
                      <span className="text-muted-foreground">{m.music_sheet_different({ number: namesake }, o)}</span>
                    ) : null}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ui-control-sm"
                    onClick={(event) => {
                      const row = event.currentTarget.closest('li');
                      const next = row?.nextElementSibling ?? row?.previousElementSibling;
                      sheet.remove(point);
                      (next?.querySelector('button') ?? status.current)?.focus();
                    }}
                  >
                    {m.music_sheet_remove({}, o)}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                </div>
                {!credit ? (
                  <p className="text-sm">{m.music_sheet_missing({}, o)}</p>
                ) : changed ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <p>{m.music_sheet_changed({}, o)}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={(event) => {
                        const row = event.currentTarget.closest('li');
                        sheet.update(point, credit.reading);
                        requestAnimationFrame(() => row?.querySelector('a')?.focus());
                      }}
                    >
                      {m.music_sheet_current({}, o)}
                    </Button>
                  </div>
                ) : (
                  render(credit, point)
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function CueSheet(props: Props) {
  const { sheet, scope } = props;
  const o = { locale: scope.locale as never };
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = m.music_sheet_title({}, o);
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {title}{' '}
        <span className="tabular-nums">
          {sheet.points.length}/{sheetLimit}
        </span>
      </Button>
      {sheet.blocked && (
        <p role="alert" className="text-sm">
          {m.music_sheet_blocked({}, o)}
        </p>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={m.music_sheet_description({}, o)}
        closeLabel={m.music_sheet_close({}, o)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && (
          <div
            onClick={(e) => {
              if (e.target instanceof Element && e.target.closest('a:not([target])') && !e.ctrlKey && !e.metaKey)
                setOpen(false);
            }}
          >
            <Review {...props} />
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
