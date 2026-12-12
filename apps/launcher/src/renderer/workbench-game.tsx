import type { Instance, LoaderState, ModAction, ModReview, WorkbenchContext } from '@rezics/launcher-contract';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction } from './actions';
import { Contributions, type ContributionsApi } from './workbench-library';
import { ModFiles } from './workbench-mod-files';
import { ChangeReview } from './workbench-mod-review';

type GameApi = ContributionsApi &
  Pick<
    DesktopApi,
    'onModFolderChanged' | 'readWorkbenchMods' | 'previewWorkbenchMods' | 'chooseWorkbenchMod' | 'applyWorkbenchMods'
  >;
type Loader = WorkbenchContext['loaders'][number];

function Loaders({ api, instanceId, loaders }: { api: GameApi; instanceId: string; loaders: Loader[] }) {
  const [state, setState] = useState<LoaderState>();
  const [review, setReview] = useState<{ plan: ModReview; action: ModAction | undefined }>();
  const [progress, setProgress] = useState('');
  const returnTo = useRef<HTMLElement | null>(null);
  const manager = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const action = useAction();
  const busy = action.pending || !!review;
  useLoadingFeedback(action.pending);
  useEffect(() => {
    if (busy || !returnTo.current) return;
    const trigger = returnTo.current;
    returnTo.current = null;
    if (trigger.isConnected && !trigger.matches(':disabled')) trigger.focus();
    else manager.current?.focus();
  }, [busy]);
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
      setProgress('Reading mod files…');
      if (loader !== state?.loader) setState(undefined);
      const request = revision.current;
      try {
        const files = await api.readWorkbenchMods({ instanceId, loader });
        if (request === revision.current) setState(files);
      } catch (error) {
        setState(undefined);
        throw error;
      }
    });
  }

  function preview(change?: ModAction) {
    if (!state) return;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const selection = { instanceId, loader: state.loader };
    void action.run(async () => {
      setNotice('');
      const request = revision.current;
      setProgress(change ? 'Checking mod changes…' : 'Checking file names and contents…');
      const plan = change
        ? await api.previewWorkbenchMods({ ...selection, ...change })
        : await api.chooseWorkbenchMod(selection);
      if (request === revision.current && plan) setReview({ plan, action: change });
    });
  }

  function apply(plan: ModReview) {
    void action.run(async () => {
      try {
        setProgress(plan.imports?.length ? 'Verifying and importing files…' : 'Applying mod changes…');
        const result = await api.applyWorkbenchMods(plan.revision);
        setState(result);
        const count = plan.imports?.length;
        setNotice(count ? (count === 1 ? 'Imported 1 mod.' : 'Imported ' + count + ' mods.') : 'Mod changes applied.');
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
              <MetaLine
                className="muted"
                items={[
                  loader.strategy === 'rename'
                    ? 'File renaming'
                    : loader.strategy === 'list'
                      ? 'Ordered list'
                      : 'Custom configuration',
                  loader.stateFile ? loader.directory + '/' + loader.stateFile : loader.directory,
                  loader.extension,
                ]}
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={(state?.loader === loader.id ? 'Rescan mods with ' : 'Manage mods with ') + loader.title}
              onClick={() => read(loader.id)}
            >
              {state?.loader === loader.id ? 'Rescan mods' : 'Manage mods'}
            </Button>
          </li>
        ))}
      </ul>
      {action.pending && <Pending>{progress}</Pending>}
      <Failure error={action.error} />
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      {state && (
        <section className="grid min-w-0 gap-2 wrap-anywhere" aria-label="Mod manager">
          <div className="section-heading">
            <h3 ref={manager} tabIndex={-1}>
              {loaders.find((loader) => loader.id === state.loader)?.title}
            </h3>
            <div className="actions">
              <Button size="sm" disabled={busy} onClick={() => preview()}>
                Import mod
              </Button>
              {state.orderable && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || state.restore === 'missing' || state.restore === 'changed'}
                  onClick={() => preview({ action: 'restore' })}
                >
                  Restore configuration
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setState(undefined)}>
                Close
              </Button>
            </div>
          </div>
          {review && (
            <ChangeReview
              review={review.plan}
              action={review.action}
              pending={action.pending}
              apply={() => apply(review.plan)}
              cancel={() => setReview(undefined)}
            />
          )}
          <div className={review ? 'hidden' : 'grid min-w-0 gap-2'}>
            {state.extensions?.length ? (
              <p className="muted">
                Accepts {state.extensions.join(', ')}.{' '}
                {state.extensions.includes('.zip')
                  ? 'ZIP files stay intact for this loader.'
                  : 'To import several mods, choose a ZIP with only these file types and no folders.'}
              </p>
            ) : null}
            {state.restore === 'missing' && (
              <p className="muted">A restore point is saved when you change the configuration.</p>
            )}
            {state.restore === 'changed' && (
              <p className="text-sm" role="status">
                The configuration changed outside Launcher. Restore is unavailable to protect those edits.
              </p>
            )}
            <ModFiles key={state.loader} state={state} locked={busy} preview={preview} />
          </div>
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
