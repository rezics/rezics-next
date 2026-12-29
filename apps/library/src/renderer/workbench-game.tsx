import { identityPeers } from '@rezics/ui/short-identifier';
import type {
  Instance,
  LoaderState,
  ModAction,
  ModReview,
  ProviderSaveReview,
  WorkbenchContext,
} from '@rezics/launcher-contract';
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
    | 'previewProviderSave'
    | 'applyProviderSave'
    | 'onModFolderChanged'
    | 'readWorkbenchMods'
    | 'previewWorkbenchMods'
    | 'chooseWorkbenchMod'
    | 'applyWorkbenchMods'
  >;
type Loader = WorkbenchContext['loaders'][number];

function RecoveryNotice({ result }: { result: NonNullable<LoaderState['recovery']> }) {
  return (
    <div role="status" className="grid gap-1 border-l-2 border-primary pl-3 text-sm">
      {result.kind === 'toggle' ? (
        <>
          <strong>{result.completed ? 'Interrupted rename completed' : 'Interrupted rename rolled back'}</strong>
          <p>
            <bdi>{result.name}</bdi> is {result.enabled ? 'enabled' : 'disabled'}.{' '}
            {result.completed ? 'The new name was kept.' : 'The original name was kept.'}
          </p>
        </>
      ) : (
        <>
          <strong>{result.completed ? 'Interrupted import completed' : 'Interrupted import rolled back'}</strong>
          <p>
            {result.count} {result.count === 1 ? 'file' : 'files'} in the batch.{' '}
            {result.completed ? 'The imported files were kept.' : 'Review the import again to retry.'}
          </p>
        </>
      )}
    </div>
  );
}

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
        setNotice(
          plan.rename
            ? 'Renamed to ' + plan.rename.to + '.'
            : count
              ? count === 1
                ? 'Imported 1 mod.'
                : 'Imported ' + count + ' mods.'
              : 'Mod changes applied.',
        );
      } catch (error) {
        setState(undefined);
        setNotice('Open the loader again to review its current files.');
        throw error;
      } finally {
        setReview(undefined);
      }
    });
  }

  const tied = identityPeers(
    loaders,
    (row) => row.id,
    (row) => [row.title, row.strategy, row.directory, row.stateFile],
  );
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
                  ...(loader.additionalRoots?.map((root) => root.directory) ?? []),
                  tied.has(loader.id) && loader.extension,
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
          {review?.plan.recovery ? (
            <RecoveryNotice result={review.plan.recovery} />
          ) : (
            !review && state.recovery && <RecoveryNotice result={state.recovery} />
          )}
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
            {state.roots && (
              <ul className="text-sm">
                {state.roots.map((root) => (
                  <li key={root.directory}>
                    <code>{root.directory}</code> · {root.extensions.join(', ')}
                  </li>
                ))}
              </ul>
            )}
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
    (context.games.length > 0 ||
      context.loaders.length > 0 ||
      context.commands.length > 0 ||
      context.views.some(({ location }) => location === 'game'))
  );
}

export function ProviderGames({
  api,
  instanceId,
  games,
  running,
}: {
  api: GameApi;
  instanceId: string;
  games: WorkbenchContext['games'];
  running: boolean;
}) {
  const [review, setReview] = useState<ProviderSaveReview>();
  const [notice, setNotice] = useState('');
  const action = useAction();
  useLoadingFeedback(action.pending);
  if (!games.length) return null;

  function preview(game: string, directory: string) {
    void action.run(async () => {
      setNotice('');
      setReview(undefined);
      const value = await api.previewProviderSave({ instanceId, game, directory });
      if (value.current === value.proposed) setNotice('Already using ' + value.current + ' for saves.');
      else setReview(value);
    });
  }

  function apply(value: ProviderSaveReview) {
    void action.run(async () => {
      try {
        const result = await api.applyProviderSave(value.revision);
        setNotice('Now using ' + result.proposed + ' for saves.');
      } finally {
        setReview(undefined);
      }
    });
  }

  const peers = identityPeers(
    games,
    (row) => row.id,
    (row) => [row.title, row.executable],
  );
  return (
    <section aria-label="Recognized games" className="grid min-w-0 gap-3 pt-2 wrap-anywhere">
      <h2>Game support</h2>
      {games.map((game) => (
        <div key={game.id} className="grid gap-1">
          <p>
            <strong>{game.title}</strong> {peers.has(game.id) && <bdi>{game.extension}</bdi>}
          </p>
          {game.executable && (
            <p className="muted">Matched {[game.executable, ...(game.evidence ?? [])].join(' · ')}</p>
          )}
          {game.saveDirectories?.map((directory) => (
            <div key={directory} className="section-heading">
              <span className="text-sm">
                Suggested saves · <bdi>{directory}</bdi>
              </span>
              {game.selectedSave === directory ? (
                <span className="muted">Selected for backups</span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={running || action.pending || !!review}
                  onClick={() => preview(game.id, directory)}
                >
                  Review folder
                </Button>
              )}
            </div>
          ))}
        </div>
      ))}
      {running && games.some((game) => game.saveDirectories) && (
        <p className="muted">Close the game to change saves.</p>
      )}
      {review && (
        <section aria-label="Review save folder" className="grid gap-2 border-t pt-3 text-sm">
          <h3>Use this folder for backups and restores?</h3>
          <p>{review.game}</p>
          <p>
            Current · <bdi>{review.current}</bdi>
          </p>
          <p>
            Suggested · <bdi>{review.proposed}</bdi>
          </p>
          <p className="muted">Existing files stay in place. You can choose another folder in Settings.</p>
          <div className="actions">
            <Button disabled={running || action.pending} onClick={() => apply(review)}>
              Use save folder
            </Button>
            <Button variant="outline" disabled={action.pending} onClick={() => setReview(undefined)}>
              Cancel
            </Button>
          </div>
        </section>
      )}
      {action.pending && <Pending>Checking save folder…</Pending>}
      <Failure error={action.error} />
      {notice && <p role="status">{notice}</p>}
    </section>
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
      <ProviderGames key={instance.id} api={api} instanceId={instance.id} games={context.games} running={running} />
      {context.loaders.length > 0 && (
        <section className="grid min-w-0 gap-3 pt-2 wrap-anywhere" aria-label="Game support">
          <h2>Mod loaders</h2>
          {running ? (
            <p className="muted">Close the game to manage mods.</p>
          ) : (
            <Loaders key={instance.id} api={api} instanceId={instance.id} loaders={context.loaders} />
          )}
        </section>
      )}
      <Contributions api={api} context={context} instanceId={instance.id} />
    </>
  );
}
