import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, ListPlus } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ConnectionRead } from '../pages/subject-connections-window';
import { downloadLocalBlob } from '../../shell/local-download';
import { cueRows, cueText } from './music-sheet-text';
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
  const [batch, check] = useState(() => ({ points: sheet.blocked ? [] : sheet.points, scope, read }));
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
  const rows = !sheet.blocked && credits ? cueRows(sheet.points, credits, scope) : undefined;
  const missing = rows?.some((row) => !row.credit && !row.changed);
  const [preview, show] = useState<string>();
  const [message, notify] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const action = useRef<HTMLButtonElement>(null);
  const returning = useRef<'action' | 'status' | undefined>(undefined);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  useLayoutEffect(() => {
    if (preview || returning.current || sheet.blocked) {
      const focus = sheet.blocked || returning.current === 'status' ? status.current : action.current;
      focus?.focus();
      focus?.scrollIntoView({ block: 'nearest' });
      returning.current = undefined;
    }
  }, [preview, sheet.blocked]);

  function back(reason = '') {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    returning.current = reason ? 'status' : 'action';
    show(undefined);
    notify(reason);
  }

  async function download() {
    if (!preview || pending.current) return;
    if (!sheet.current()) return back();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    notify('');
    try {
      const checked = await reviewCues(sheet.points, scope, read, controller.signal);
      if (controller.signal.aborted) return;
      if (!sheet.current()) return back();
      if (cueText(cueRows(sheet.points, checked, scope), scope) !== preview) {
        setCredits(checked);
        return back(m.music_paper_retry({}, o));
      }
      downloadLocalBlob(new Blob([preview], { type: 'text/plain;charset=utf-8' }), 'rezics-cue-sheet.txt');
      notify(m.music_paper_requested({}, o));
    } catch {
      if (!controller.signal.aborted) notify(m.music_paper_failed({}, o));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  if (preview)
    return (
      <div className="min-w-0 space-y-3 wrap-anywhere" data-slot="cue-preview">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="ui-control"
            ref={action}
            aria-disabled={busy || undefined}
            onClick={download}
          >
            {m.music_paper_download({}, o)}
          </Button>
          <Button type="button" variant="outline" className="ui-control" onClick={() => back()}>
            {m.music_paper_back({}, o)}
          </Button>
        </div>
        <div className="text-sm" role="status">
          {busy ? m.subject_relation_loading({}, o) : message}
        </div>
        <pre className="font-sans text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap tabular-nums">
          {preview}
        </pre>
      </div>
    );
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere" data-slot="cue-review">
      <div ref={status} tabIndex={-1} role="status" className="text-sm text-muted-foreground">
        {message && !sheet.blocked && <p className="text-foreground">{message}</p>}
        {sheet.blocked
          ? m.music_sheet_blocked({}, o)
          : !sheet.points.length
            ? m.music_sheet_empty({}, o)
            : !credits
              ? m.subject_relation_loading({}, o)
              : sheet.points.length === sheetLimit
                ? m.music_sheet_full({}, o)
                : null}
        {missing && <p>{m.music_sheet_find({}, o)}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {rows?.some((row) => row.credit) && (
          <Button
            type="button"
            ref={action}
            variant="outline"
            className="ui-control"
            onClick={() => {
              if (!sheet.current()) return;
              const text = cueText(rows, scope);
              notify(text ? '' : m.music_paper_limit({}, o));
              show(text);
            }}
          >
            {m.music_paper_preview({}, o)}
          </Button>
        )}
        {(missing || sheet.blocked) && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              const points = sheet.blocked ? sheet.reload() : sheet.points;
              if (!points || (!sheet.blocked && !sheet.current())) return;
              notify('');
              setCredits(undefined);
              check({ points, scope, read });
              status.current?.focus();
            }}
          >
            {sheet.blocked ? m.music_paper_reload({}, o) : m.subject_section_retry({}, o)}
          </Button>
        )}
      </div>
      {rows && (
        <ol className="divide-y divide-border">
          {rows.map(({ key, point, credit, number, changed, relation }, index) => {
            return (
              <li key={key} className="min-w-0 py-2">
                <div className="flex items-center justify-between gap-x-3 text-sm">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                    <span className="font-medium tabular-nums">{number}</span>
                    {relation && <span className="text-muted-foreground">{relation}</span>}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ui-control-sm"
                    onClick={(event) => {
                      const row = event.currentTarget.closest('li');
                      const next = row?.nextElementSibling ?? row?.previousElementSibling;
                      notify('');
                      sheet.remove(point);
                      (next?.querySelector('button') ?? status.current)?.focus();
                    }}
                  >
                    {m.music_sheet_remove({}, o)}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                </div>
                {!credit && !changed ? (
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
                        notify('');
                        sheet.update(point, changed);
                        requestAnimationFrame(() => row?.querySelector('a')?.focus());
                      }}
                    >
                      {m.music_sheet_current({}, o)}
                    </Button>
                  </div>
                ) : (
                  credit && render(credit, point)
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
          sheet.current();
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
