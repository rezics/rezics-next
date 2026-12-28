import { FolderOpen, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import { projectLabels, syncedLabels } from './project-labels';
import { projectFailure, type ProjectSave } from './project-save';
import { projectData, projectLimit, projectNameLimit, type Project, type ProjectHead } from './project-store';
import { checkWorkingSource } from './working-addition';
import type { WorkingComparison } from './working-file';

type Props = {
  save: ProjectSave;
  comparison: WorkingComparison;
  undoable: boolean;
  enter: (project: Project | undefined, comparison?: WorkingComparison) => void;
};

export function ProjectShelf(props: Props) {
  const copy = projectLabels[getLocale()];
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const applied = useRef(false);
  const { save } = props;
  const account = save.adapter ? syncedLabels[getLocale()] : null;
  if (!save.store) return null;
  return (
    <>
      <Button
        ref={trigger}
        data-projects
        className={knowledgeControl}
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={save.saving}
        onClick={() => {
          applied.current = false;
          setOpen(true);
        }}
      >
        <FolderOpen aria-hidden />
        {account?.projects ?? copy.projects}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={account?.projects ?? copy.projects}
        description={account?.member ?? copy.visitor}
        className="sm:max-w-xl"
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => (applied.current ? false : (trigger.current ?? false))}
      >
        {open && (
          <Shelf
            {...props}
            enter={(project, comparison) => {
              applied.current = !!comparison;
              setOpen(false);
              props.enter(project, comparison);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

export function ProjectStatus({ save }: { save: ProjectSave }) {
  const copy = projectLabels[getLocale()];
  if (!save.active) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
      <bdi className="font-semibold">{save.active.head.name}</bdi>
      {save.issue ? (
        <span role="alert">
          {copy[save.issue]}
          {save.issue === 'unavailable' && (
            <Button className={knowledgeControl} variant="link" onClick={save.retry}>
              {copy.retry}
            </Button>
          )}
        </span>
      ) : (
        <span className="text-muted-foreground">{save.saving ? copy.saving : copy.saved}</span>
      )}
    </div>
  );
}

const blank: WorkingComparison = { claim: '', sources: [], conclusion: '' };
type Action = { kind: 'open' | 'remove'; item: ProjectHead } | { kind: 'create' | 'keep' | 'rename' | 'close' };

function Shelf({ save, comparison, undoable, enter }: Props) {
  const locale = getLocale();
  const copy = projectLabels[locale];
  const account = save.adapter ? syncedLabels[locale] : null;
  const store = save.store!;
  const active = save.active;
  const populated = !!(comparison.sources.length || comparison.claim || comparison.conclusion);
  const [entries, setEntries] = useState<ProjectHead[]>();
  const [action, setAction] = useState<Action>();
  const [name, setName] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<ReturnType<typeof projectFailure> | 'unverified'>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const listed = useRef(save.generation);
  const controller = useRef<AbortController | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    void store.list(current.signal).then(
      (items) => {
        if (current.signal.aborted) return;
        setEntries(items);
        setBusy(false);
      },
      (cause) => {
        if (current.signal.aborted) return;
        setError(projectFailure(cause));
        setBusy(false);
      },
    );
    return () => current.abort();
  }, [store, reload]);

  // Do not abort a confirmed action or replace its subject during an incoming batch.
  useLayoutEffect(() => {
    if (busy || action || listed.current === save.generation) return;
    listed.current = save.generation;
    setReload((n) => n + 1);
  }, [busy, action, save.generation]);

  useLayoutEffect(() => {
    if (action) {
      const field = form.current?.querySelector('input');
      (field ?? form.current)?.focus();
      field?.select();
    } else if (previous.current) {
      if (previous.current.isConnected) previous.current.focus();
      else list.current?.focus();
      previous.current = null;
    }
  }, [action]);

  const lost = undoable || (active ? !save.saved : populated);
  function choose(next: Action) {
    previous.current = document.activeElement as HTMLElement;
    setError(undefined);
    setName(next.kind === 'rename' ? active!.head.name : '');
    setAction(next);
  }
  async function confirm(next: Action) {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || busy) return;
    setError(undefined);
    setBusy(true);
    try {
      if (next.kind === 'remove') {
        const items = await store.remove(next.item, signal);
        if (signal.aborted) return;
        if (next.item.id === active?.head.id) enter(undefined, blank);
        else {
          setEntries(items);
          setFilter('');
          setAction(undefined);
        }
      } else if (next.kind === 'close') {
        enter(undefined, blank);
      } else if (next.kind === 'open') {
        const result = await store.open(next.item, locale, signal);
        if (signal.aborted) return;
        const sources = await Promise.all(result.comparison.sources.map(checkWorkingSource));
        if (signal.aborted) return;
        // The project may have been removed or revised while checking its public links.
        const latest = await store.list(signal);
        if (!latest.some((entry) => entry.id === next.item.id && entry.version === next.item.version)) {
          if (!signal.aborted) {
            setError('conflict');
            setEntries(latest);
          }
          return;
        }
        if (!signal.aborted) enter(result.project, { ...result.comparison, sources });
      } else {
        const snapshot = next.kind === 'create' ? blank : comparison;
        const data = projectData(snapshot, locale, active?.data.paths);
        if (!data) {
          setError('unverified');
          return;
        }
        const result = await store.save(name.trim(), data, signal, next.kind === 'rename' ? active?.head : undefined);
        if (!signal.aborted) enter(result, next.kind === 'create' ? blank : undefined);
      }
    } catch (cause) {
      if (!signal.aborted) setError(projectFailure(cause));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  const editing = action && ['keep', 'create', 'rename'].includes(action.kind);
  const discarding =
    lost &&
    action &&
    !['keep', 'rename'].includes(action.kind) &&
    (action.kind !== 'remove' || action.item.id === active?.head.id);
  const keep = active ? copy.duplicate : copy.keep;
  const peers = identityPeers(
    entries ?? [],
    (item) => item.id,
    (item) => [item.name],
  );
  const suffix = (item: ProjectHead) => {
    const matches = peers.get(item.id);
    return matches ? <bdi className="font-mono text-xs"> · {shortenIdentifier(item.id, matches)}</bdi> : null;
  };
  const visible = entries?.filter((item) =>
    item.name.toLocaleLowerCase(locale).includes(filter.trim().toLocaleLowerCase(locale)),
  );
  return (
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <p>{account ? (save.enabled ? account.scope : account.paused) : copy.local}</p>
      {error && <p role="alert">{copy[error]}</p>}
      {busy && (
        <p role="status">
          {action?.kind === 'open' ? m.knowledge_reference_loading() : m.knowledge_private_preparing()}
        </p>
      )}
      {!entries && !busy && (
        <Button
          className={knowledgeControl}
          variant="outline"
          onClick={() => {
            setError(undefined);
            setReload(reload + 1);
          }}
        >
          {copy.retry}
        </Button>
      )}
      {action && (
        <div ref={form} tabIndex={-1} className="space-y-3">
          <h3 className="font-semibold">
            {action.kind === 'keep' ? keep : copy[action.kind]}
            {'item' in action && (
              <>
                {' '}
                · <bdi>{action.item.name}</bdi>
                {suffix(action.item)}
              </>
            )}
          </h3>
          {editing && (
            <label className="grid gap-1.5">
              {copy.name}
              <Input
                maxLength={projectNameLimit}
                autoComplete="off"
                value={name}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing && name.trim()) void confirm(action);
                }}
              />
            </label>
          )}
          {action.kind === 'keep' && (
            <p>
              {m.research_sources()} {comparison.sources.length}
              {comparison.claim && (
                <>
                  {' '}
                  · <bdi>{comparison.claim}</bdi>
                </>
              )}
            </p>
          )}
          {action.kind === 'remove' && <p>{account?.confirm ?? copy.confirm}</p>}
          {discarding && <p>{copy.discard}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              className={knowledgeControl}
              variant="outline"
              onClick={() => {
                setAction(undefined);
                setError(undefined);
                if (error === 'conflict' || error === 'removed') setReload(reload + 1);
              }}
              disabled={busy}
            >
              {m.editor_cancel()}
            </Button>
            <Button
              className={knowledgeControl}
              variant={action.kind === 'remove' || discarding ? 'destructive' : 'default'}
              disabled={busy || (!!editing && !name.trim())}
              onClick={() => void confirm(action)}
            >
              {action.kind === 'keep' ? keep : copy[action.kind]}
            </Button>
          </div>
        </div>
      )}
      {entries && (
        <div ref={list} tabIndex={-1} hidden={!!action} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {populated && (
              <Button className={knowledgeControl} disabled={busy} onClick={() => choose({ kind: 'keep' })}>
                {keep}
              </Button>
            )}
            <Button
              className={knowledgeControl}
              disabled={busy}
              variant={populated ? 'outline' : 'default'}
              onClick={() => choose({ kind: 'create' })}
            >
              {copy.create}
            </Button>
          </div>
          {active && (
            <div className="flex flex-wrap items-center gap-x-2">
              <bdi className="font-semibold">{active.head.name}</bdi>
              {suffix(active.head)}
              {save.saved && (
                <Button
                  variant="ghost"
                  className={knowledgeControl}
                  disabled={busy}
                  onClick={() => choose({ kind: 'rename' })}
                >
                  {copy.rename}
                </Button>
              )}
              <Button
                variant="ghost"
                className={knowledgeControl}
                disabled={busy}
                onClick={() => choose({ kind: 'close' })}
              >
                {copy.close}
              </Button>
            </div>
          )}
          <h3 className="font-semibold">
            {copy.recent}{' '}
            <span className="font-normal text-muted-foreground">
              {entries.length} / {projectLimit}
            </span>
          </h3>
          {entries.length > 6 && (
            <Input
              type="search"
              aria-label={copy.search}
              placeholder={copy.search}
              autoComplete="off"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          )}
          {!visible?.length && <p className="text-muted-foreground">{entries.length ? copy.noResults : copy.empty}</p>}
          <ul className="divide-y divide-border">
            {visible?.map((item) => {
              const current = item.id === active?.head.id && item.version === active.head.version;
              return (
                <li key={item.id} className="flex items-center gap-2 py-1">
                  <Button
                    className={
                      knowledgeControl +
                      ' h-auto min-w-0 flex-1 flex-wrap justify-between gap-x-3 py-2 whitespace-normal'
                    }
                    variant="ghost"
                    disabled={busy || current}
                    onClick={() => {
                      const next = { kind: 'open', item } as const;
                      if (lost) choose(next);
                      else void confirm(next);
                    }}
                  >
                    <span className="grid min-w-0 gap-1">
                      <span>
                        <bdi>{item.name}</bdi>
                        {suffix(item)}
                      </span>
                      <span className="font-normal text-muted-foreground">
                        {m.research_sources()} {item.count} ·{' '}
                        {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
                          item.updated,
                        )}
                      </span>
                    </span>
                    {current ? copy.current : copy.open}
                  </Button>
                  <Button
                    className={knowledgeControl}
                    variant="ghost"
                    disabled={busy}
                    onClick={() => choose({ kind: 'remove', item })}
                  >
                    <Trash2 aria-hidden />
                    <span className="sr-only">
                      {copy.remove} · {item.name}
                      {suffix(item)}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
