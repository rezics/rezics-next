import type { Instance, LoaderState, ModAction, ModFile, ModReview, WorkbenchContext } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction } from './actions';
import { Contributions, type ContributionsApi } from './workbench-library';

type GameApi = ContributionsApi &
  Pick<
    DesktopApi,
    'onModFolderChanged' | 'readWorkbenchMods' | 'previewWorkbenchMods' | 'chooseWorkbenchMod' | 'applyWorkbenchMods'
  >;
type Loader = WorkbenchContext['loaders'][number];

function Configuration({ title, value }: { title: string; value: string }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <h4 className="text-sm font-semibold">{title}</h4>
      <pre dir="ltr" className="max-h-52 overflow-auto bg-muted p-2 text-xs">
        {value
          ? value.replace(/[\u202a-\u202e\u2066-\u2069]/gu, (char) => '\\u' + char.charCodeAt(0).toString(16))
          : '(empty)'}
      </pre>
    </div>
  );
}

function ChangeReview({
  review,
  pending,
  apply,
  cancel,
}: {
  review: ModReview;
  pending: boolean;
  apply: () => void;
  cancel: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const enabled = review.mods.filter((mod) => mod.enabled);
  return (
    <section aria-label="Review mod changes" className="grid min-w-0 gap-3 border-t border-border pt-3 wrap-anywhere">
      <h3 tabIndex={-1} ref={title}>
        Review mod changes
      </h3>
      <p className="text-sm">{review.change}</p>
      {review.before !== undefined && review.after !== undefined && (
        <div className="grid min-w-0 gap-2 lg:grid-cols-2">
          <Configuration title="Before" value={review.before} />
          <Configuration title="After" value={review.after} />
        </div>
      )}
      <div>
        <h4 className="text-sm font-semibold">{review.orderable ? 'Resulting load order' : 'Enabled after changes'}</h4>
        {enabled.length ? (
          <ol className="max-h-48 list-decimal overflow-auto pl-6 text-sm">
            {enabled.map(({ name }) => (
              <li key={name}>{name}</li>
            ))}
          </ol>
        ) : (
          <p className="muted">No mods enabled.</p>
        )}
      </div>
      <div className="actions">
        <Button disabled={pending} onClick={apply}>
          Apply changes
        </Button>
        <Button variant="outline" disabled={pending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

function ModFiles({
  state,
  locked,
  preview,
}: {
  state: LoaderState;
  locked: boolean;
  preview: (change: ModAction) => void;
}) {
  const active = state.mods.filter((mod) => mod.enabled);
  function move(mod: ModFile, direction: 'up' | 'down') {
    const up = direction === 'up';
    const Icon = up ? ArrowUp : ArrowDown;
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${mod.name} ${direction}`}
        disabled={locked || mod === (up ? active[0] : active.at(-1))}
        onClick={() => preview({ action: 'move', name: mod.name, direction })}
      >
        <Icon aria-hidden="true" />
      </Button>
    );
  }
  return state.mods.length ? (
    <ol className="rows" aria-label="Mod files">
      {state.mods.map((mod) => {
        const label = mod.enabled ? 'Disable' : 'Enable';
        return (
          <li className="row-item row-content" key={mod.name}>
            <div className="row-text">
              <strong>{mod.name}</strong>
            </div>
            <div className="actions">
              <Badge variant={mod.enabled ? 'secondary' : 'outline'}>{mod.enabled ? 'Enabled' : 'Disabled'}</Badge>
              {state.orderable && mod.enabled && (
                <>
                  {move(mod, 'up')}
                  {move(mod, 'down')}
                </>
              )}
              <Button
                size="sm"
                variant="outline"
                aria-label={`${label} ${mod.name}`}
                disabled={locked}
                onClick={() => preview({ action: 'toggle', name: mod.name, enabled: !mod.enabled })}
              >
                {label}
              </Button>
            </div>
          </li>
        );
      })}
    </ol>
  ) : (
    <p className="muted">No matching mod files. Choose a local mod to import.</p>
  );
}

function Loaders({ api, instanceId, loaders }: { api: GameApi; instanceId: string; loaders: Loader[] }) {
  const [state, setState] = useState<LoaderState>();
  const [review, setReview] = useState<ModReview>();
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const action = useAction();
  const busy = action.pending || !!review;
  useEffect(
    () =>
      api.onModFolderChanged((changed) => {
        if (changed !== instanceId) return;
        revision.current += 1;
        setReview(undefined);
        setState(undefined);
        setNotice('The mod folder changed. Open a loader to read it again.');
      }),
    [api, instanceId],
  );

  function read(loader: string) {
    void action.run(async () => {
      setNotice('');
      setState(undefined);
      const request = revision.current;
      const files = await api.readWorkbenchMods({ instanceId, loader });
      if (request === revision.current) setState(files);
    });
  }

  function preview(change?: ModAction) {
    if (!state) return;
    const selection = { instanceId, loader: state.loader };
    void action.run(async () => {
      setNotice('');
      const request = revision.current;
      const plan = change
        ? await api.previewWorkbenchMods({ ...selection, ...change })
        : await api.chooseWorkbenchMod(selection);
      if (request === revision.current && plan) setReview(plan);
    });
  }

  function apply(plan: ModReview) {
    void action.run(async () => {
      try {
        const result = await api.applyWorkbenchMods(plan.revision);
        setState(result);
        setNotice('Mod changes applied.');
      } catch (error) {
        setState(undefined);
        setNotice('Open the loader again to review its current files.');
        throw error;
      } finally {
        setReview(undefined);
      }
    });
  }

  return (
    <>
      <ul className="rows">
        {loaders.map((loader) => (
          <li key={loader.id} className="row-content row-item">
            <div className="row-text">
              <strong>{loader.title}</strong>
              <MetaLine className="muted" items={[loader.extension, loader.directory, loader.stateFile]} />
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Manage mods with ${loader.title}`}
              onClick={() => read(loader.id)}
            >
              {state?.loader === loader.id ? 'Rescan mods' : 'Manage mods'}
            </Button>
          </li>
        ))}
      </ul>
      {action.pending && <Pending>Checking mod files…</Pending>}
      <Failure error={action.error} />
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      {state && (
        <section className="grid min-w-0 gap-2 wrap-anywhere" aria-label="Mod manager">
          <div className="section-heading">
            <h3>{loaders.find((loader) => loader.id === state.loader)?.title}</h3>
            <div className="actions">
              <Button size="sm" disabled={busy} onClick={() => preview()}>
                Import mod
              </Button>
              {state.orderable && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => preview({ action: 'restore' })}>
                  Restore configuration
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setState(undefined)}>
                Close
              </Button>
            </div>
          </div>
          {review ? (
            <ChangeReview
              review={review}
              pending={action.pending}
              apply={() => apply(review)}
              cancel={() => setReview(undefined)}
            />
          ) : (
            <ModFiles state={state} locked={busy} preview={preview} />
          )}
        </section>
      )}
    </>
  );
}

export function hasGameContributions(context?: WorkbenchContext) {
  return (
    !!context &&
    (context.loaders.length > 0 ||
      context.commands.length > 0 ||
      context.views.some(({ location }) => location === 'game'))
  );
}

export function WorkbenchGame({
  api,
  instance,
  running,
  context,
}: {
  api: GameApi;
  instance: Instance;
  running: boolean;
  context: WorkbenchContext;
}) {
  return (
    <>
      {(context.games.length > 0 || context.loaders.length > 0) && (
        <section className="grid min-w-0 gap-3 pt-2 wrap-anywhere" aria-label="Game support">
          {context.loaders.length > 0 && <h2>Mod loaders</h2>}
          {context.games.map((game) => (
            <p key={game.id} className="muted">
              {game.title} · {game.extension}
            </p>
          ))}
          {context.loaders.length > 0 &&
            (running ? (
              <p className="muted">Close the game to manage mods.</p>
            ) : (
              <Loaders key={instance.id} api={api} instanceId={instance.id} loaders={context.loaders} />
            ))}
        </section>
      )}
      <Contributions api={api} context={context} instanceId={instance.id} />
    </>
  );
}
