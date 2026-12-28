import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, ListPlus } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ConnectionRead } from '../pages/subject-connections-window';
import { recordingType } from './recording-reader/model';
import {
  cueKey,
  reviewCues,
  sameCue,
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

type Mark = {
  sheet: Sheet;
  point: CuePoint;
  locale: string;
  description: string;
  read: ConnectionRead;
};

export function KeepCue({ sheet, point, locale, description, read }: Mark) {
  const o = { locale: locale as never };
  const saved = sheet.points.find((p) => cueKey(p) === cueKey(point));
  const kept = saved && sameCue(saved, point);
  const number = saved ? sheet.points.indexOf(saved) + 1 : 0;
  const changed =
    kept && (saved.inbound !== point.inbound || saved.cursor !== point.cursor || saved.reading !== point.reading);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const open = changed && sheet.choosing === panel;
  const cancel = () => {
    sheet.choose(undefined);
    trigger.current?.focus();
  };
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        size="sm"
        className="ui-control-sm"
        variant={changed ? 'outline' : kept ? 'secondary' : 'ghost'}
        aria-describedby={description}
        aria-pressed={changed ? undefined : !!kept}
        aria-expanded={changed ? !!open : undefined}
        aria-controls={open ? panel : undefined}
        disabled={!kept && (!!saved || sheet.points.length >= sheetLimit)}
        onClick={() => {
          if (changed) sheet.choose(open ? undefined : panel);
          else if (saved) sheet.remove(saved);
          else sheet.keep(point);
        }}
      >
        {changed ? (
          m.music_sheet_relocate({ number }, o)
        ) : kept ? (
          <>
            <Check aria-hidden />
            {m.music_sheet_kept({}, o)}
          </>
        ) : (
          <>
            <ListPlus aria-hidden />
            {m.music_sheet_keep({}, o)}
          </>
        )}
      </Button>
      {kept && !changed && sheet.notice === number && (
        <p className="basis-full text-sm sm:ms-32" role="status">
          {m.music_sheet_moved({ number }, o)}
        </p>
      )}
      {open && saved && (
        <Relocation
          id={panel}
          sheet={sheet}
          point={point}
          saved={saved}
          read={read}
          locale={locale}
          description={description}
          cancel={cancel}
        />
      )}
    </>
  );
}

function Relocation({
  id,
  sheet,
  point,
  saved,
  read,
  locale,
  description,
  cancel,
}: Mark & {
  id: string;
  saved: CuePoint;
  cancel: () => void;
}) {
  const o = { locale: locale as never };
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    first.current?.focus({ preventScroll: true });
    first.current?.scrollIntoView({ block: 'center' });
    return () => {
      pending.current?.abort();
    };
  }, [saved]);
  const place = (cue: CuePoint) =>
    saved.inbound === point.inbound
      ? m.library_window_number({ page: cue.page }, o)
      : cue.inbound
        ? m.music_sheet_recording_page({ page: cue.page }, o)
        : m.music_sheet_work_page({ page: cue.page }, o);
  return (
    <div
      id={id}
      className="min-w-0 basis-full space-y-2 py-2 text-sm wrap-anywhere sm:ms-32"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <p id={id + '-prompt'}>
        {saved.inbound === point.inbound && saved.page === point.page
          ? m.music_sheet_refresh({}, o)
          : m.music_sheet_move_prompt({ from: place(saved), to: place(point) }, o)}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          ref={first}
          className="ui-control"
          aria-describedby={description + ' ' + id + '-prompt'}
          aria-disabled={busy || undefined}
          onClick={async () => {
            if (pending.current) return;
            const check = new AbortController();
            pending.current = check;
            setBusy(true);
            await sheet.relocate(saved, point, read, check.signal);
            if (!check.signal.aborted) cancel();
          }}
        >
          {busy ? m.subject_relation_loading({}, o) : m.music_sheet_use_page({}, o)}
        </Button>
        <Button type="button" className="ui-control" variant="outline" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
    </div>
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
        {missing && <p>{m.music_sheet_find({}, o)}</p>}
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
        onClick={() => {
          sheet.choose(undefined);
          setOpen(true);
        }}
      >
        {title}{' '}
        <span className="tabular-nums">
          {sheet.points.length}/{sheetLimit}
        </span>
      </Button>
      {sheet.notice === 'failed' && (
        <p className="basis-full text-sm" role="alert">
          {m.music_sheet_move_failed({}, o)}
        </p>
      )}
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
