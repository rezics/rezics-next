import type { JournalStatus } from './journal-departure';
import {
  visualNovelJournalLabels as labels,
  visualNovelJournalLimits as limits,
  visualNovelJournalStatuses as statuses,
  type Instance,
  type VisualNovelJournal,
  type VisualNovelJournalDesktopApi,
  type VisualNovelJournalDraft,
  type VisualNovelJournalImport,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Progress } from '@rezics/ui/shadcn/progress';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Eye, EyeOff, Plus, X } from 'lucide-react';
import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';

type Props = {
  api: Omit<VisualNovelJournalDesktopApi, 'listVisualNovelJournals'>;
  instance: Instance;
  refresh: () => void;
};

const ratings = [
  { value: 'none', label: 'Unrated' },
  ...Array.from({ length: 10 }, (_, index) => ({ value: String(index + 1), label: `${index + 1} / 10` })),
];

function editable({ status, rating, routes, notes }: VisualNovelJournal): VisualNovelJournalDraft {
  return { status, rating, routes, notes };
}

type RecordState = { saved: VisualNovelJournal; draft: VisualNovelJournalDraft };
type Work = ReturnType<typeof useJournalWork>;
const Visit = createContext<Work | null>(null);

function useJournalWork(conceal: boolean) {
  const action = useAction();
  const [record, setRecord] = useState<RecordState>();
  const [incoming, setIncoming] = useState<VisualNovelJournalImport>();
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const dirty = !!record && JSON.stringify(record.draft) !== JSON.stringify(editable(record.saved));
  const status: JournalStatus | undefined = action.pending
    ? 'Working'
    : incoming
      ? 'Import review'
      : dirty
        ? action.error
          ? 'Unsaved · Error'
          : 'Unsaved'
        : action.error
          ? 'Check journal'
          : undefined;

  // Reopen a clean journal from disk. Never replace a draft's base revision with a new read.
  useEffect(() => {
    if (!visible && !status) {
      setRecord(undefined);
      setMessage('');
    }
  }, [visible, status]);
  return { conceal, action, record, setRecord, incoming, setIncoming, message, setMessage, setVisible, dirty, status };
}

export function JournalVisit({
  children,
  report,
  deciding = false,
}: {
  children: ReactNode;
  report?: (status: JournalStatus | undefined) => void;
  deciding?: boolean;
}) {
  const work = useJournalWork(deciding);
  useLayoutEffect(() => {
    report?.(work.status);
  }, [report, work.status]);
  useLayoutEffect(() => () => report?.(undefined), [report]);
  return <Visit.Provider value={work}>{children}</Visit.Provider>;
}

export function VisualNovelJournalPanel(props: Props): ReactNode {
  const visit = useContext(Visit);
  if (!visit)
    return (
      <JournalVisit key={props.instance.id}>
        <VisualNovelJournalPanel {...props} />
      </JournalVisit>
    );
  return <Panel {...props} work={visit} />;
}

function Panel({ work, ...props }: Props & { work: Work }) {
  const id = 'vn-journal-heading';
  const { setVisible, record } = work;
  useLayoutEffect(() => {
    setVisible(true);
    return () => setVisible(false);
  }, [setVisible]);
  return (
    <section aria-labelledby={id} className="stack max-w-3xl">
      <div className="section-heading">
        <h2 id={id} tabIndex={-1}>
          Reading journal
        </h2>
        <span className="muted">On this device</span>
      </div>
      {record && record.saved.instanceId === props.instance.id ? (
        <Editor {...props} work={work} record={record} />
      ) : (
        <OpenJournal {...props} accept={work.setRecord} />
      )}
    </section>
  );
}

function OpenJournal({ api, instance, accept }: Props & { accept: (record: RecordState) => void }) {
  const read = useRemote(useCallback(() => api.readVisualNovelJournal(instance.id), [api, instance.id]));
  useLayoutEffect(() => {
    if (read.data?.instanceId === instance.id) accept({ saved: read.data, draft: editable(read.data) });
  }, [read.data, instance.id, accept]);
  return (
    <>
      {read.pending && <Pending>Opening journal…</Pending>}
      <Failure error={read.error} retry={read.reload} />
    </>
  );
}

function Playtime({ api, journal }: Pick<Props, 'api'> & { journal: VisualNovelJournal }) {
  const action = useAction();
  const [duration, setDuration] = useState(journal.recordedSeconds);
  if (duration === undefined) return null;
  return (
    <div className="actions">
      <span className="muted">
        {typeof duration === 'number'
          ? `${Math.floor(duration / 3600)} h ${Math.floor((duration % 3600) / 60)} min recorded across installations of this Subject`
          : duration === 'available'
            ? 'Game Footprints · linked Subject'
            : 'Recorded time is unavailable.'}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={action.pending}
        onClick={() =>
          void action.run(async () => {
            const result = await api.readVisualNovelJournal(journal.instanceId, true);
            setDuration(result.recordedSeconds);
          })
        }
      >
        {action.pending ? 'Checking…' : 'Check recorded time'}
      </Button>
      <Failure error={action.error} />
    </div>
  );
}

function Editor({ api, instance, work, record, refresh }: Props & { work: Work; record: RecordState }) {
  const id = useId();
  const { saved, draft } = record;
  const { action, incoming, setIncoming, setRecord, dirty, message, setMessage } = work;
  const conceal = work.conceal;
  const [revealed, setRevealed] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [replaceNotes, setReplaceNotes] = useState(false);
  useLayoutEffect(() => {
    if (conceal) hide();
  }, [conceal]);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!message) return;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement?.matches(':disabled'))
        notice.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [message]);
  const focusRoute = useRef(false);
  const lastRoute = useRef<HTMLInputElement>(null);
  const busy = action.pending;
  const locked = busy || !!incoming;

  const completed = draft.routes.filter((route) => route.completed).length;
  const names = draft.routes.map((route) => route.name.trim().normalize().toLowerCase());
  const routeError = names.some((name) => !name)
    ? 'Enter a name for each route.'
    : new Set(names).size !== names.length
      ? 'Give each route a different name.'
      : undefined;

  function hide() {
    setRevealed(false);
    setIncludeNotes(false);
    setReplaceNotes(false);
  }

  useEffect(() => {
    if (focusRoute.current) lastRoute.current?.focus();
    focusRoute.current = false;
  }, [draft.routes.length]);

  useEffect(() => {
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  function change(patch: Partial<VisualNovelJournalDraft>) {
    setMessage('');
    setIncludeNotes(false);
    setRecord({ saved, draft: { ...draft, ...patch } });
  }

  function reset(journal: VisualNovelJournal, notice: string) {
    hide();
    setRecord({ saved: journal, draft: editable(journal) });
    setMessage(notice);
  }

  function confirmImport() {
    if (!incoming) return;
    const { status, rating, routes, notes } = incoming.draft;
    const next = { status, rating, routes, notes: replaceNotes && notes !== null ? notes : draft.notes };
    change(next);
    setIncoming(undefined);
    setMessage(
      saved.revision && JSON.stringify(next) === JSON.stringify(editable(saved))
        ? 'The saved journal already matches these values.'
        : 'Review the draft and save to apply it.',
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <fieldset className="grid min-w-0 flex-1 gap-2">
          <legend className="mb-2 text-sm font-medium">Reading status</legend>
          <div className="actions">
            {statuses.map((status) => (
              <Button
                key={status}
                size="sm"
                variant={draft.status === status ? 'default' : 'outline'}
                aria-pressed={draft.status === status}
                disabled={locked}
                onClick={() => change({ status })}
              >
                {labels[status]}
              </Button>
            ))}
          </div>
        </fieldset>
        <Field className="w-auto">
          <FieldLabel htmlFor={id + '-rating'}>My rating</FieldLabel>
          <Select
            items={ratings}
            value={draft.rating === null ? 'none' : String(draft.rating)}
            disabled={locked}
            onValueChange={(value) => {
              if (value) change({ rating: value === 'none' ? null : Number(value) });
            }}
          >
            <SelectTrigger id={id + '-rating'} className="min-w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {ratings.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Playtime key={saved.revision} api={api} journal={saved} />
      <section aria-labelledby={id + '-routes'} className="grid gap-3 border-t pt-4">
        <div className="section-heading">
          <h3 id={id + '-routes'} className="text-sm font-medium">
            Routes and endings
          </h3>
          <Button
            size="sm"
            variant="outline"
            disabled={locked || draft.routes.length >= limits.routes}
            onClick={() => {
              focusRoute.current = true;
              change({ routes: [...draft.routes, { name: '', completed: false }] });
            }}
          >
            <Plus />
            Add route
          </Button>
        </div>
        {draft.routes.length ? (
          <Progress
            aria-label="Route progress"
            value={completed}
            max={draft.routes.length}
            aria-valuetext={`${completed} of ${draft.routes.length} complete`}
            className="gap-1"
          >
            <span className="muted tabular-nums">
              {completed} of {draft.routes.length} complete
            </span>
          </Progress>
        ) : (
          <p className="muted">Add a route or an ending to track it separately from reading status.</p>
        )}
        {draft.routes.map((route, index) => {
          const patch = (values: Partial<typeof route>) =>
            change({
              routes: draft.routes.map((item, i) => (index === i ? { ...item, ...values } : item)),
            });
          const invalid = !names[index] || names.indexOf(names[index]!) !== index;
          return (
            <div key={index} className="flex min-w-0 items-center gap-3">
              <Checkbox
                aria-label={`Complete ${route.name || 'route ' + (index + 1)}`}
                checked={route.completed}
                disabled={locked}
                onCheckedChange={(completed) => patch({ completed })}
              />
              <Input
                ref={index === draft.routes.length - 1 ? lastRoute : null}
                className="min-w-0 flex-1"
                aria-label={`Route ${index + 1}`}
                name={`route-${index + 1}`}
                placeholder="Route or ending name"
                maxLength={limits.routeName}
                value={route.name}
                disabled={locked}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid}
                aria-describedby={invalid ? id + '-route-error' : undefined}
                onChange={(event) => patch({ name: event.target.value })}
              />
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove route ${index + 1}`}
                disabled={locked}
                onClick={() => change({ routes: draft.routes.filter((_, i) => index !== i) })}
              >
                <X />
              </Button>
            </div>
          );
        })}
        {routeError && <FieldError id={id + '-route-error'}>{routeError}</FieldError>}
        {draft.routes.length === limits.routes && <p className="muted">All {limits.routes} route slots are in use.</p>}
      </section>

      <Field className="border-t pt-4">
        <div className="section-heading">
          <h3 id={id + '-notes'} className="text-sm font-medium">
            Private notes
          </h3>
          <Button
            variant="outline"
            size="sm"
            disabled={locked && !revealed}
            aria-expanded={revealed}
            onClick={() => (revealed ? hide() : setRevealed(true))}
          >
            {revealed ? (
              <>
                <EyeOff />
                Hide notes
              </>
            ) : (
              <>
                <Eye />
                {draft.notes ? 'Reveal notes' : 'Add notes'}
              </>
            )}
          </Button>
        </div>
        {revealed && (
          <>
            <Textarea
              aria-labelledby={id + '-notes'}
              maxLength={limits.notes}
              name="journal-notes"
              spellCheck={false}
              className="min-h-28 max-h-72"
              autoComplete="off"
              disabled={locked}
              value={draft.notes}
              placeholder="Where did you leave off?"
              onChange={(event) => change({ notes: event.target.value })}
            />
            <FieldDescription>
              {draft.notes.length.toLocaleString()} / {limits.notes.toLocaleString()} · Saves as plain text on this
              device. Notes hide when this window loses focus.
            </FieldDescription>
          </>
        )}
      </Field>
      <div className="actions">
        <Button
          disabled={locked || !!routeError || (!dirty && saved.revision !== null)}
          onClick={() =>
            void action.run(async () => {
              setMessage('');
              const next = await api.updateVisualNovelJournal(instance.id, draft, saved.revision);
              reset(next, 'Journal saved.');
              refresh();
            })
          }
        >
          Save journal
        </Button>
        {dirty && (
          <Button disabled={locked} variant="outline" onClick={() => reset(saved, '')}>
            Discard draft
          </Button>
        )}
        {dirty && <span className="muted">Draft kept while you switch panels. Save before quitting Launcher.</span>}
        {!dirty && saved.updatedAt && (
          <time className="muted" dateTime={saved.updatedAt}>
            Updated {new Date(saved.updatedAt).toLocaleString()}
          </time>
        )}
      </div>
      <Failure error={action.error} />
      {action.error && (
        <div>
          <Button
            variant="outline"
            disabled={locked}
            onClick={() =>
              void action.run(async () => reset(await api.readVisualNovelJournal(instance.id), 'Journal reloaded.'))
            }
          >
            {dirty ? 'Discard draft and reload' : 'Reload journal'}
          </Button>
        </div>
      )}
      {message && (
        <p ref={notice} tabIndex={-1} role="status" className="muted">
          {message}
        </p>
      )}
      <section aria-label="Journal files" className="grid gap-3 border-t pt-4">
        {incoming ? (
          <>
            <p id="vn-journal-import" tabIndex={-1} className="wrap-anywhere text-sm">
              Import from{' '}
              <strong>
                <bdi>{incoming.title}</bdi>
              </strong>{' '}
              into{' '}
              <strong>
                <bdi>{instance.name}</bdi>
              </strong>
              ?
            </p>
            <p className="muted">
              {labels[incoming.draft.status]} ·{' '}
              {incoming.draft.rating === null ? 'Unrated' : incoming.draft.rating + ' / 10'} ·{' '}
              {incoming.draft.routes.length} {incoming.draft.routes.length === 1 ? 'route' : 'routes'}. This replaces
              the status, rating and checklist in your draft.
            </p>
            {incoming.draft.notes !== null && (
              <Field orientation="horizontal">
                <Checkbox id={id + '-replace'} checked={replaceNotes} onCheckedChange={setReplaceNotes} />
                <FieldLabel htmlFor={id + '-replace'}>Replace private notes with the file’s notes</FieldLabel>
              </Field>
            )}
            <div className="actions">
              <Button size="sm" onClick={confirmImport}>
                Use as draft
              </Button>
              <Button size="sm" variant="outline" onClick={() => setIncoming(undefined)}>
                Cancel import
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="actions">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || dirty}
                onClick={() =>
                  void action.run(async () => {
                    hide();
                    setMessage('');
                    const preview = await api.importVisualNovelJournal();
                    setReplaceNotes(false);
                    setIncoming(preview ?? undefined);
                  })
                }
              >
                Import journal
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || dirty || !saved.revision}
                onClick={() =>
                  void action.run(async () => {
                    setMessage('');
                    if (!saved.revision) return;
                    hide();
                    const exported = await api.exportVisualNovelJournal(instance.id, saved.revision, includeNotes);
                    if (exported)
                      setMessage(includeNotes ? 'Exported with private notes.' : 'Exported without private notes.');
                  })
                }
              >
                Export journal
              </Button>
              {revealed && saved.notes && !dirty && (
                <Field orientation="horizontal" className="w-auto">
                  <Checkbox
                    id={id + '-include'}
                    checked={includeNotes}
                    disabled={busy}
                    onCheckedChange={setIncludeNotes}
                  />
                  <FieldLabel htmlFor={id + '-include'}>Include private notes</FieldLabel>
                </Field>
              )}
            </div>
            <p className="muted">
              Exports include the saved title, status, rating and routes.
              {saved.notes && !revealed && ' Reveal notes to include them.'}
            </p>
          </>
        )}
      </section>
    </>
  );
}
