import { type FocusEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Columns3, Ellipsis, Plus, RefreshCw, Table2 } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { nameLimit } from './device-tables';
import { defaultView, emptyTable } from './records';
import {
  failure,
  LibraryError,
  type Entry,
  type Failure,
  type Location,
  type Project,
  type Snapshot,
  type TableLibrary,
} from './project-library';
import { projectCopy } from './project-copy';
import type { ProjectSave } from './project-save';

type Action =
  | { kind: 'rename' | 'duplicate' | 'remove' | 'latest'; item: Entry }
  | { kind: 'create' | 'rescue' | 'leave' };
export type Libraries = { device: TableLibrary; account: TableLibrary | null; key: string; refreshing: boolean };
export type Enter = (location: Location, project?: Project) => void;
type Props = {
  copy: TableCopy;
  home: boolean;
  visitor: boolean;
  libraries: Libraries;
  location: Location;
  current: Snapshot;
  initial: Project | undefined;
  save: ProjectSave;
  dirty: boolean;
  enter: Enter;
};

export function ProjectPanel({
  copy,
  home,
  visitor,
  libraries,
  location,
  current,
  initial,
  save,
  dirty,
  enter,
}: Props) {
  const locale = getLocale();
  const words = projectCopy[locale];
  const [action, setAction] = useState<Action>();
  const [target, setTarget] = useState(location);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure>();
  const [refresh, setRefresh] = useState(0);
  const seen = useRef(save.generation);
  const [path, setPath] = useState<string[]>([]);
  const [page, setPage] = useState<Awaited<ReturnType<TableLibrary['list']>>>();
  const work = useRef<AbortController | null>(null);
  const library = libraries[location]!;
  const destination = libraries[target]!;
  const limit = target === 'device' ? nameLimit : 80;
  const title = action?.kind === 'leave' ? copy.leave : action ? words[action.kind] : '';
  const visibility = visitor ? words.visitor : words.member;
  const opener = useRef<HTMLButtonElement | null>(null);
  const remember = (event: FocusEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
  };
  const homeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => () => work.current?.abort(), []);
  useEffect(() => {
    if (!home || location !== 'account' || busy || action || seen.current === save.generation) return;
    seen.current = save.generation;
    setRefresh((n) => n + 1);
  }, [home, location, busy, action, save.generation]);
  useEffect(() => {
    if (!home || (location === 'account' && libraries.refreshing)) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPage(undefined);
    setError(undefined);
    void library.list(signal, path.at(-1)).then(
      (result) => {
        if (!signal.aborted) setPage(result);
      },
      (cause) => {
        if (!signal.aborted) setError(failure(cause));
      },
    );
    return () => controller.abort();
  }, [home, library, path, refresh, location, libraries.refreshing]);

  function prompt(next: Action, to = location) {
    setTarget(to);
    setError(undefined);
    setName(next.kind === 'rename' ? next.item.name : '');
    setAction(next);
  }
  function close() {
    if (busy) return;
    setAction(undefined);
    setError(undefined);
    if (home && error) setRefresh((n) => n + 1);
  }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (work.current) return;
    const controller = new AbortController();
    work.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      await task(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setError(failure(error));
    } finally {
      if (!controller.signal.aborted) {
        work.current = null;
        setBusy(false);
      }
    }
  }
  function submit() {
    if (!action) return;
    if (action.kind === 'leave') return enter(location);
    void run(async (signal) => {
      if (action.kind === 'latest') {
        const latest = await destination.open(action.item, signal);
        if (!signal.aborted) enter(target, latest);
        return;
      }
      if (action.kind === 'remove' || action.kind === 'rename') {
        if (action.kind === 'remove') await destination.remove(action.item, signal);
        else await destination.rename(action.item, name.trim(), signal);
        if (signal.aborted) return;
        setAction(undefined);
        setPath([]);
        homeButton.current?.focus();
        return;
      }
      let snapshot: Snapshot = current;
      if (action.kind === 'create') snapshot = { table: emptyTable, view: defaultView, page: 1 };
      if (action.kind === 'duplicate') {
        const loaded = await destination.open(action.item, signal);
        if (loaded.entry.version !== action.item.version) throw new LibraryError('changed');
        snapshot = loaded;
      }
      if (signal.aborted) return;
      const project = await destination.save(name.trim(), snapshot, signal);
      if (!signal.aborted) enter(target, project);
    });
  }
  const linkCount = current.table.rows.filter((row) => row.reference).length;
  const needsName = action && action.kind !== 'remove' && action.kind !== 'leave' && action.kind !== 'latest';
  const blocked =
    busy ||
    (target === 'account' && libraries.refreshing) ||
    error === 'uncertain' ||
    error === 'changed' ||
    error === 'removed' ||
    error === 'denied';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const control = knowledgeControl + ' max-w-full whitespace-normal';

  return (
    <>
      {home ? (
        <section className="space-y-3 pb-3 border-b border-border">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-semibold text-lg">{words.home}</h2>
            <Button
              ref={homeButton}
              variant="ghost"
              className={control}
              aria-label={m.knowledge_retry()}
              disabled={busy}
              onClick={() => setPath([])}
            >
              <RefreshCw aria-hidden />
            </Button>
            {library.can('create') && (
              <Button className={control} disabled={busy} onFocus={remember} onClick={() => prompt({ kind: 'create' })}>
                <Plus aria-hidden />
                {words.create}
              </Button>
            )}
          </div>
          {libraries.account && (
            <div className="flex flex-wrap gap-2">
              {(['device', 'account'] as const).map((place) => (
                <Button
                  key={place}
                  className={control}
                  disabled={busy}
                  aria-pressed={location === place}
                  variant={location === place ? 'secondary' : 'ghost'}
                  onClick={() => {
                    if (place !== location) enter(place);
                  }}
                >
                  {words[place]}
                </Button>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {location === 'device' ? (
              <>
                <strong>{words.device}</strong> · {visibility}
              </>
            ) : libraries.refreshing ? (
              m.knowledge_private_preparing()
            ) : library.can('revise') ? (
              words.remote
            ) : (
              words.readonly
            )}
          </p>
          {error && !action ? (
            <p role="alert" className="text-sm text-destructive">
              {words[error]}
            </p>
          ) : null}
          {location === 'account' && libraries.refreshing ? null : !page && !error ? (
            <p role="status">{m.knowledge_private_preparing()}</p>
          ) : (
            page && (
              <>
                {!page.items.length ? (
                  <p className="text-sm">{words.empty}</p>
                ) : (
                  <ul className="divide-y divide-border border-y border-border">
                    {page.items.map((item) => {
                      const Icon = item.board ? Columns3 : Table2;
                      return (
                        <li key={item.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            className="flex flex-1 items-center gap-3 min-w-0 py-3 px-1 rounded-md text-start hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                            disabled={busy}
                            onClick={() =>
                              void run(async (signal) => {
                                const project = await library.open(item, signal);
                                if (!signal.aborted) enter(location, project);
                              })
                            }
                          >
                            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1">
                              <bdi className="block font-semibold">{item.name}</bdi>
                              <span className="text-sm text-muted-foreground">
                                {copy.records} · {item.count} · {date.format(item.updated)}
                                {location === 'account' && (
                                  <>
                                    {' '}
                                    · <bdi>{item.id.slice(-8)}</bdi>
                                  </>
                                )}
                              </span>
                            </span>
                          </button>
                          {(library.can('rename') || library.can('create') || library.can('delete')) && (
                            <Menu
                              title={item.name}
                              trigger={
                                <Button
                                  variant="ghost"
                                  className={control}
                                  disabled={busy}
                                  onFocus={remember}
                                  aria-label={item.name + ' · ' + m.knowledge_navigation_more()}
                                >
                                  <Ellipsis aria-hidden />
                                </Button>
                              }
                              entries={[
                                {
                                  type: 'item',
                                  label: words.rename,
                                  disabled: !library.can('rename'),
                                  onSelect: () => prompt({ kind: 'rename', item }),
                                },
                                {
                                  type: 'item',
                                  label: words.duplicate,
                                  disabled: !library.can('create'),
                                  onSelect: () => prompt({ kind: 'duplicate', item }),
                                },
                                {
                                  type: 'destructive',
                                  label: words.remove,
                                  disabled: !library.can('delete'),
                                  onSelect: () => prompt({ kind: 'remove', item }),
                                },
                              ]}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {(path.length > 0 || page.nextCursor) && (
                  <div className="flex gap-2">
                    <Button
                      className={control}
                      variant="outline"
                      disabled={busy || !path.length}
                      onClick={() => setPath(path.slice(0, -1))}
                    >
                      {m.prq_previous()}
                    </Button>
                    <Button
                      className={control}
                      variant="outline"
                      disabled={busy || !page.nextCursor}
                      onClick={() => setPath([...path, page.nextCursor!])}
                    >
                      {m.prq_next()}
                    </Button>
                  </div>
                )}
              </>
            )
          )}
        </section>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className={control}
            variant="outline"
            disabled={save.saving || busy}
            onFocus={remember}
            onClick={() => (dirty ? prompt({ kind: 'leave' }) : enter(location))}
          >
            <ArrowLeft aria-hidden />
            {words.home}
          </Button>
          {initial && location === 'account' && save.error === 'changed' && (
            <Button
              className={control}
              variant="outline"
              disabled={save.saving || busy || libraries.refreshing || save.offline}
              onFocus={remember}
              onClick={() => prompt({ kind: 'latest', item: initial.entry })}
            >
              <RefreshCw aria-hidden />
              {words.latest}
            </Button>
          )}
          {(!initial || location === 'account' || save.error || !save.writable) && (
            <Button
              className={control}
              disabled={save.saving}
              onFocus={remember}
              onClick={() => prompt({ kind: 'rescue' }, 'device')}
            >
              {words.keep}
            </Button>
          )}
          {libraries.account?.can('create') && (!initial || location === 'device' || save.error || !save.writable) && (
            <Button
              className={control}
              disabled={save.saving}
              onFocus={remember}
              onClick={() => prompt({ kind: 'rescue' }, 'account')}
            >
              {initial && location === 'account' ? words.rescue : words.upload}
            </Button>
          )}
        </div>
      )}
      <ResponsiveDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={title}
        description={null}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => (opener.current?.isConnected ? opener.current : (homeButton.current ?? false))}
      >
        {action && (
          <form
            className="space-y-4 [overflow-wrap:anywhere]"
            onSubmit={(event) => {
              event.preventDefault();
              if (!blocked && (!needsName || name.trim())) submit();
            }}
          >
            {'item' in action && (
              <p>
                <bdi className="font-semibold">{action.item.name}</bdi> · {copy.records}{' '}
                {action.kind === 'latest' ? current.table.rows.length : action.item.count}
                {target === 'account' && (
                  <>
                    {' '}
                    · <bdi>{action.item.id.slice(-8)}</bdi>
                  </>
                )}
              </p>
            )}
            {needsName && (
              <label className="grid gap-1 text-sm font-medium">
                {words.name}
                <Input
                  autoFocus
                  className="ui-control"
                  dir="auto"
                  value={name}
                  maxLength={limit}
                  autoComplete="off"
                  required
                  disabled={blocked}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(undefined);
                  }}
                />
              </label>
            )}
            {action.kind === 'leave' ? (
              <p>{copy.lose}</p>
            ) : action.kind === 'latest' ? (
              <p>{dirty ? copy.lose : words.changed}</p>
            ) : action.kind === 'remove' ? (
              <p>
                {words[target]} · {target === 'account' ? words.accountTrash : words.confirm}
              </p>
            ) : (
              action.kind !== 'rename' && (
                <div className="space-y-2 text-sm">
                  {target === 'device' ? (
                    <>
                      <p>{visibility}</p>
                      <p>{words.local}</p>
                    </>
                  ) : (
                    <p>{words.remote}</p>
                  )}
                  {action.kind === 'rescue' && !!linkCount && (
                    <p>
                      {copy.note} · {linkCount}
                    </p>
                  )}
                </div>
              )
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {words[error]}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className={control}
                disabled={blocked || (!!needsName && !name.trim())}
                variant={needsName || (action.kind === 'latest' && !dirty) ? 'default' : 'destructive'}
              >
                {busy
                  ? words.saving
                  : action.kind === 'leave'
                    ? copy.discard
                    : action.kind === 'remove' || action.kind === 'rename' || action.kind === 'latest'
                      ? words[action.kind]
                      : target === 'device'
                        ? words.keep
                        : words.upload}
              </Button>
              <Button className={control} type="button" variant="ghost" disabled={busy} onClick={close}>
                {m.editor_cancel()}
              </Button>
            </div>
          </form>
        )}
      </ResponsiveDialog>
    </>
  );
}
