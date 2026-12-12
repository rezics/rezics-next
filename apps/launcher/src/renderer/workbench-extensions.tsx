import type { ExtensionEdit, ExtensionReview, WorkbenchExtension, WorkbenchState } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { FileUp, Star } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { useConnection } from './launcher-mode';

type ExtensionApi = Pick<
  DesktopApi,
  | 'listWorkbenchExtensions'
  | 'onExtensionsChanged'
  | 'chooseWorkbenchExtension'
  | 'previewGitHubExtension'
  | 'installWorkbenchExtension'
  | 'editWorkbenchExtension'
>;

function Access({ manifest, source }: Pick<ExtensionReview, 'manifest' | 'source'>) {
  const { games, loaders, commands, views, libraries } = manifest.contributes;
  const scripts = commands?.length || loaders?.some((loader) => loader.strategy === 'script');
  return (
    <div className="grid gap-2 text-sm wrap-anywhere">
      {manifest.description && <p className="whitespace-pre-wrap">{manifest.description}</p>}
      <p>Declared publisher · {manifest.id.split('.')[0]}</p>
      {source.kind === 'github' ? (
        <p>
          GitHub · {source.repository} · {source.tag} · {source.asset}
        </p>
      ) : (
        <p>Local file</p>
      )}
      <p>
        SHA-256 · <code>{source.sha256}</code>
      </p>
      <h4 className="font-semibold">What this extension can do</h4>
      <ul className="grid list-disc gap-1 pl-5">
        {libraries?.map((library) => (
          <li key={library.id}>Add the “{library.title}” layout to Library.</li>
        ))}
        {games?.map((game) => (
          <li key={game.id}>
            Recognize {game.title} by <code>{game.executable}</code>.
          </li>
        ))}
        {views?.map((view) => (
          <li key={view.id}>
            Display “{view.title}” in{' '}
            {view.location === 'overlay' ? 'Overlay' : view.location === 'game' ? 'game details' : 'Library'}.
          </li>
        ))}
        {commands?.map((command) => (
          <li key={command.id}>Offer the command “{command.title}”.</li>
        ))}
        {loaders?.map((loader) => (
          <li key={loader.id}>
            Manage {loader.extensions.join(', ')} files in <code>{loader.directory}</code> for{' '}
            <code>{loader.game}</code>.
            {loader.strategy === 'rename' ? (
              ' Enable or disable mods by renaming files.'
            ) : (
              <>
                {' '}
                Read and edit{' '}
                <code>
                  {loader.directory}/{loader.stateFile}
                </code>
                .
              </>
            )}
          </li>
        ))}
        {manifest.contributes.settings && <li>Store settings for this extension.</li>}
      </ul>
      {scripts && (
        <p className="muted">
          Scripts receive only the data supplied by Launcher. They have no direct access to files, credentials or the
          network.
        </p>
      )}
      {loaders && (
        <p className="muted">
          Review changes before Launcher writes files. Only import mods you trust. Games may run mod code.
        </p>
      )}
    </div>
  );
}

function Review({
  review,
  pending,
  install,
  cancel,
}: {
  review: ExtensionReview;
  pending: boolean;
  install: () => void;
  cancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="stack border-y border-border py-4" aria-label="Review extension">
      <h3 tabIndex={-1} ref={heading} className="wrap-anywhere">
        Review {review.manifest.name} · {review.manifest.version}
      </h3>
      <p className="muted wrap-anywhere">
        {review.manifest.id}
        {review.replaces && <> · Replaces version {review.replaces}</>}
      </p>
      <Access {...review} />
      <div className="actions">
        <Button disabled={pending} onClick={install}>
          {review.replaces ? 'Replace extension' : 'Install extension'}
        </Button>
        <Button variant="outline" disabled={pending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

function InstalledExtension({
  extension,
  safeMode,
  favorite,
  locked,
  edit,
  remove,
  update,
  toggleFavorite,
}: {
  extension: WorkbenchExtension;
  safeMode: boolean;
  favorite: boolean;
  locked: boolean;
  edit: (value: ExtensionEdit) => void;
  remove: () => Promise<unknown>;
  update: (() => void) | undefined;
  toggleFavorite: () => void;
}) {
  const { manifest, enabled, revision, source, settings } = extension;
  const { id, name, version } = manifest;
  return (
    <li className="row-item pb-2">
      <div className="row-content">
        <div className="row-text">
          <strong>{name}</strong>
          <MetaLine
            className="muted"
            items={[version, id, source.kind === 'github' ? source.repository : 'Local file']}
          />
        </div>
        <div className="actions">
          <Badge variant={enabled && !safeMode ? 'secondary' : 'outline'}>
            {enabled ? (safeMode ? 'Paused' : 'Enabled') : 'Disabled'}
          </Badge>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Favorite ${name}`}
            aria-pressed={favorite}
            disabled={locked}
            onClick={toggleFavorite}
          >
            <Star aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={locked}
            onClick={() =>
              edit({
                action: enabled ? 'disable' : 'enable',
                id,
                revision,
              })
            }
          >
            {enabled ? 'Disable' : 'Enable'}
          </Button>
          {source.kind === 'github' && (
            <Button variant="outline" size="sm" disabled={locked || !update} onClick={update}>
              Check for update
            </Button>
          )}
          <ConfirmAction
            label="Remove"
            title={`Remove ${name}?`}
            description="This removes its settings and contributions. Your games and mod files stay on this device."
            disabled={locked}
            destructive
            confirm={remove}
          />
        </div>
      </div>
      {manifest.contributes.settings?.map((setting) => (
        <label key={setting.id} className="flex items-center gap-2 py-1 text-sm wrap-anywhere">
          <Checkbox
            name={`${id}/${setting.id}`}
            checked={settings[setting.id] ?? setting.default}
            disabled={locked}
            onCheckedChange={(value) => edit({ action: 'configure', id, revision, key: setting.id, value })}
          />
          {setting.title}
        </label>
      ))}
      <NativeDisclosure label="Source and permissions">
        <Access {...extension} />
      </NativeDisclosure>
    </li>
  );
}

export function WorkbenchExtensions({ api, offline }: { api: ExtensionApi; offline: boolean }) {
  const fields = useId();
  const online = useConnection();
  const [url, setUrl] = useState('');
  const [sha, setSha] = useState('');
  const [review, setReview] = useState<ExtensionReview>();
  const [notice, setNotice] = useState('');
  const state = useRemote(api.listWorkbenchExtensions);
  const reload = state.reload;
  const generation = useRef(0);
  useEffect(
    () =>
      api.onExtensionsChanged(() => {
        generation.current += 1;
        setReview(undefined);
        reload();
      }),
    [api, reload],
  );
  const action = useAction();
  const locked = action.pending || !!review || state.pending;
  const installed = state.data;
  const favorites = installed?.favorites ?? [];
  const missing = favorites.filter((id) => !installed?.extensions.some(({ manifest }) => manifest.id === id));

  function preview(read: () => Promise<ExtensionReview | null>, updating?: WorkbenchExtension) {
    void action.run(async () => {
      setNotice('');
      const started = generation.current;
      const next = await read();
      if (!next) return;
      if (generation.current !== started) throw new Error('Extensions changed. Review this source again.');
      if (updating) {
        if (next.manifest.id !== updating.manifest.id)
          throw new Error('This GitHub release belongs to another extension.');
        if (next.source.sha256 === updating.source.sha256) {
          setNotice(`${updating.manifest.name} is up to date.`);
          return;
        }
      }
      setReview(next);
    });
  }

  function install(revision: string) {
    void action.run(async () => {
      try {
        const { manifest } = await api.installWorkbenchExtension(revision);
        setNotice(`Installed ${manifest.name} ${manifest.version}.`);
        setUrl('');
        setSha('');
      } finally {
        setReview(undefined);
        reload();
      }
    });
  }

  async function change(edit: ExtensionEdit): Promise<WorkbenchState> {
    setNotice('');
    try {
      return await api.editWorkbenchExtension(edit);
    } finally {
      reload();
    }
  }
  function edit(edit: ExtensionEdit) {
    void action.run(async () => {
      const result = await change(edit);
      if (edit.action === 'safe-mode' && !edit.enabled && result.safeMode) {
        setNotice('Safe mode is still active. Check your Launcher startup settings.');
      }
    });
  }
  function toggleFavorite(id: string) {
    edit({
      action: 'favorites',
      ids: favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id],
    });
  }

  return (
    <section className="stack border-b border-border pb-5" aria-labelledby={fields}>
      <div className="section-heading">
        <h2 id={fields}>Launcher extensions</h2>
        <Button variant="outline" disabled={locked} onClick={() => preview(api.chooseWorkbenchExtension)}>
          <FileUp aria-hidden="true" /> Open .rezext file
        </Button>
      </div>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!locked && url.trim() && online)
            preview(() => api.previewGitHubExtension(url.trim(), sha.trim().toLowerCase() || undefined));
        }}
      >
        <Field>
          <FieldLabel htmlFor={fields + '-github'}>GitHub repository or release URL</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              type="url"
              name="githubUrl"
              id={fields + '-github'}
              className="min-w-0 flex-[1_1_16rem]"
              placeholder="https://github.com/owner/repository"
              maxLength={512}
              value={url}
              autoComplete="off"
              spellCheck={false}
              disabled={locked}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button type="submit" disabled={locked || !online || !url.trim()}>
              Review GitHub release
            </Button>
          </div>
        </Field>
        <p className="muted">
          {!online
            ? 'No connection. Install a local file now or check GitHub later.'
            : offline
              ? 'Reviewing a release contacts GitHub once requested. No REZICS account is needed.'
              : 'Use the latest stable release, a version tag or a direct .rezext download link.'}
        </p>
        <NativeDisclosure label={sha ? 'Expected SHA-256 set' : 'Add an expected SHA-256'}>
          <Field>
            <FieldLabel htmlFor={fields + '-hash'}>Expected SHA-256 (optional)</FieldLabel>
            <Input
              id={fields + '-hash'}
              name="sha256"
              value={sha}
              maxLength={64}
              spellCheck={false}
              disabled={locked}
              onChange={(event) => setSha(event.target.value)}
            />
          </Field>
        </NativeDisclosure>
      </form>
      {review && (
        <Review
          review={review}
          pending={action.pending}
          install={() => install(review.revision)}
          cancel={() => setReview(undefined)}
        />
      )}
      {action.pending && <Pending>Working on the extension…</Pending>}
      <Failure error={action.error} />
      {notice && (
        <p className="muted wrap-anywhere" role="status">
          {notice}
        </p>
      )}
      {state.pending && !installed && <Pending>Reading installed extensions…</Pending>}
      <Failure error={state.error} retry={reload} />
      {installed && (
        <>
          <div className="section-heading">
            <h3>Installed on this device</h3>
            <Button
              variant="outline"
              size="sm"
              disabled={locked || installed.repairs?.some((item) => item.id === 'preferences')}
              onClick={() => edit({ action: 'safe-mode', enabled: !installed.safeMode })}
            >
              {installed.safeMode ? 'Exit safe mode' : 'Start safe mode'}
            </Button>
          </div>
          {installed.safeMode && (
            <p role="status">Safe mode pauses all installed Launcher extensions. Built-in features remain available.</p>
          )}
          {installed.issues.map((message, i) => (
            <Failure key={i} error={message} />
          ))}
          {installed.repairs?.map(({ id, revision }) => (
            <div key={id} className="grid justify-items-start gap-1 text-sm">
              {id !== 'preferences' && <code className="wrap-anywhere">{id}</code>}
              <ConfirmAction
                label={id === 'preferences' ? 'Reset damaged preferences' : 'Set aside damaged extension'}
                title={id === 'preferences' ? 'Reset extension preferences?' : 'Set aside ' + id + '?'}
                description={
                  id === 'preferences'
                    ? 'Keep a local backup, clear favorites and stay in safe mode. Games and installed extensions are preserved.'
                    : 'Keep a local backup of this record and free its installation slot. Review the source again to reinstall it. Your game and mod files are preserved.'
                }
                disabled={locked}
                destructive
                confirm={() => change({ action: 'quarantine', id, revision })}
              />
            </div>
          ))}
          {!installed.extensions.length && <p className="muted">No Launcher extensions installed yet.</p>}
          <ul className="rows">
            {installed.extensions.map((item) => {
              const { manifest, source, revision } = item;
              return (
                <InstalledExtension
                  key={manifest.id}
                  extension={item}
                  safeMode={installed.safeMode}
                  locked={locked}
                  favorite={favorites.includes(manifest.id)}
                  edit={edit}
                  toggleFavorite={() => toggleFavorite(manifest.id)}
                  remove={() => change({ action: 'remove', id: manifest.id, revision })}
                  update={
                    online && source.kind === 'github'
                      ? () =>
                          preview(
                            () =>
                              api.previewGitHubExtension(
                                `https://github.com/${source.repository}`,
                                undefined,
                                manifest.id,
                              ),
                            item,
                          )
                      : undefined
                  }
                />
              );
            })}
          </ul>
          {missing.length > 0 && (
            <NativeDisclosure label="Favorites not installed on this device">
              <ul className="rows">
                {missing.map((id) => (
                  <li key={id} className="row-content">
                    <code className="wrap-anywhere">{id}</code>
                    <Button size="sm" variant="ghost" disabled={locked} onClick={() => toggleFavorite(id)}>
                      Remove favorite
                    </Button>
                  </li>
                ))}
              </ul>
            </NativeDisclosure>
          )}
        </>
      )}
    </section>
  );
}
