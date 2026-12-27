import {
  installSourceLabel,
  localGameArgumentLimits,
  localGameArguments,
  type LocalGameSettings,
  type LocalGameSettingsPatch,
  type ProviderSaveReview,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState, type FormEvent } from 'react';
import { Failure, Pending, useAction } from '../renderer/actions';
import { Identifier } from '../renderer/identifier';
import { InstallSourceField, InstanceNameField, InstanceSubjectField, PathField } from '../renderer/instance-fields';
import type { DesktopApi, LocationReview, Picker } from '../shared/desktop';

function reveal(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView?.({ block: 'nearest' });
}

function LocationChanges({
  original,
  locations,
  patch,
  instanceId,
}: {
  original: LocalGameSettings;
  locations: LocationReview;
  patch: LocalGameSettingsPatch;
  instanceId: string;
}) {
  const labels = { executable: 'Game executable', workingDirectory: 'Working folder', saveDirectory: 'Save folder' };
  const source = original.installSource;
  const custom = patch.saveDirectory === undefined ? !original.defaultSaveDirectory : !!patch.saveDirectory;
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <h3 ref={reveal} tabIndex={-1}>
        Confirm game locations
      </h3>
      <p>
        <strong>
          <bdi>{original.name}</bdi>
        </strong>{' '}
        · <bdi>{installSourceLabel(source)}</bdi>
        {source?.platform === 'steam' && source.steamAppId && <> · AppID {source.steamAppId}</>}
        {source?.platform === 'custom' && (
          <>
            {' '}
            · <Identifier value={source.platformId} label="Platform" />
          </>
        )}{' '}
        · <Identifier value={instanceId} full label="Installation" />
      </p>
      <dl className="min-w-0 divide-y">
        {(['executable', 'workingDirectory', 'saveDirectory'] as const).map((field) => (
          <div key={field} className="grid min-w-0 gap-1 py-3 lg:grid-cols-[9rem_minmax(0,1fr)]">
            <dt className="font-medium">{labels[field]}</dt>
            <dd className="grid min-w-0 select-text gap-1">
              {locations[field] !== original[field] ? (
                <>
                  <span className="muted">
                    From <bdi>{original[field]}</bdi>
                  </span>
                  <span>
                    To <bdi>{locations[field]}</bdi>
                  </span>
                </>
              ) : (
                <span>
                  <bdi>{locations[field]}</bdi> · Unchanged
                </span>
              )}
              {field === 'saveDirectory' && (
                <span className="muted">
                  {custom ? 'Custom folder' : 'Default folder'} ·{' '}
                  {locations.saveAvailable ? 'Folder found' : 'Folder missing'}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {!locations.saveAvailable && (
        <p role="status">
          No saves are available here yet. Check the folder or preview an earlier backup in Saves before playing.
        </p>
      )}
      {custom === original.defaultSaveDirectory && (
        <p>
          To restore a backup made with the {custom ? 'default' : 'custom'} folder setting, switch back to that setting
          first.
        </p>
      )}
      {patch.name && (
        <p>
          New name · <bdi>{patch.name}</bdi>
        </p>
      )}
      {patch.installSource !== undefined && (
        <p>
          New source · <bdi>{installSourceLabel(patch.installSource ?? undefined)}</bdi>
          {patch.installSource?.platform === 'steam' && patch.installSource.steamAppId && (
            <> · AppID {patch.installSource.steamAppId}</>
          )}
          {patch.installSource?.platform === 'custom' && (
            <>
              {' '}
              · <Identifier value={patch.installSource.platformId} label="New platform" />
            </>
          )}
        </p>
      )}
      {patch.subjectId !== undefined &&
        (patch.subjectId ? (
          <p>
            Link to <Identifier value={patch.subjectId} full label="Catalogue game" />
          </p>
        ) : (
          <p>Remove the catalogue link.</p>
        ))}
      {patch.launchArguments && <p>Launch arguments after saving · {patch.launchArguments.length}</p>}
      <p>
        Check that these locations belong to this copy. It keeps its play and backup history. Saving won’t move or
        restore files.
      </p>
    </div>
  );
}

type Draft = {
  original: LocalGameSettings;
  patch: LocalGameSettingsPatch;
  argumentsText?: string;
};

function parseArguments(text: string) {
  const { count, total } = localGameArgumentLimits;
  if (text.length > total + count) return { error: `Use up to ${total} characters across ${count} arguments.` };
  const value = text.endsWith('\n') ? text.slice(0, -1) : text;
  try {
    return { value: localGameArguments(value ? value.split('\n') : []) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Check the launch arguments.' };
  }
}

export function LocalGameForm({
  api,
  instanceId,
  settings,
  running,
  loading,
  reload,
  refresh,
  openSaves,
}: {
  api: Pick<
    DesktopApi,
    | 'pickPath'
    | 'reviewLocalGameLocations'
    | 'updateLocalGameSettings'
    | 'previewProviderSave'
    | 'applyProviderSave'
    | 'searchInstallGames'
    | 'searchInstallPlatforms'
  >;
  instanceId: string;
  settings: LocalGameSettings;
  running: boolean;
  loading: boolean;
  reload: () => void;
  openSaves: () => void;
  refresh: (launchChanged: boolean) => void;
}) {
  const id = useId();
  const action = useAction();
  const [draft, setDraft] = useState<Draft>();
  const [saved, setSaved] = useState<'settings' | 'locations'>();
  const [locations, setLocations] = useState<LocationReview>();
  const [archiveChecked, setArchiveChecked] = useState<LocationReview>();
  const [ignored, setIgnored] = useState<string>();
  const [review, setReview] = useState<ProviderSaveReview>();
  const original = draft?.original ?? settings;
  const suggestion = !draft && settings.defaultSaveDirectory ? settings.saveSuggestion : undefined;
  const evidence = suggestion?.selection.evidenceRevision;
  const reviewed = review && review.evidenceRevision === evidence ? review : undefined;
  const stale = original.revision !== settings.revision;
  const locked = running || action.pending || stale;
  const checkArchive = !!locations?.archiveUnchecked && archiveChecked !== locations;
  const patch = draft?.patch ?? {};
  const name = patch.name ?? original.name;
  const work =
    patch.workingDirectory === undefined
      ? original.defaultWorkingDirectory
        ? undefined
        : original.workingDirectory
      : (patch.workingDirectory ?? undefined);
  const save =
    patch.saveDirectory === undefined
      ? original.defaultSaveDirectory
        ? undefined
        : original.saveDirectory
      : (patch.saveDirectory ?? undefined);
  const argumentsText = draft?.argumentsText ?? original.launchArguments.join('\n');
  const args = parseArguments(argumentsText);
  const argumentsError = draft?.argumentsText === undefined ? original.issues.launchArguments : args.error;
  const invalid = !!argumentsError || !name.trim();
  const pathsChanged =
    patch.executable !== undefined || patch.workingDirectory !== undefined || patch.saveDirectory !== undefined;

  function update(change: LocalGameSettingsPatch, text?: string) {
    setSaved(undefined);
    setLocations(undefined);
    setReview(undefined);
    setDraft((previous) => ({
      ...previous,
      original: previous?.original ?? original,
      patch: { ...previous?.patch, ...change },
      ...(text !== undefined && { argumentsText: text }),
    }));
  }

  function pick(field: Picker) {
    void action.run(async () => {
      const value = await api.pickPath(field);
      if (value) update({ [field]: value });
    });
  }

  function reviewFolder() {
    if (!suggestion || locked || loading) return;
    setSaved(undefined);
    void action.run(async () => {
      try {
        setReview(await api.previewProviderSave(suggestion.selection));
      } catch (error) {
        reload();
        throw error;
      }
    });
  }

  function applyFolder() {
    if (!reviewed || locked || loading) return;
    void action.run(async () => {
      try {
        await api.applyProviderSave(reviewed.revision);
        setSaved('settings');
        refresh(false);
      } finally {
        setReview(undefined);
        reload();
      }
    });
  }

  function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!draft || locked || loading || invalid || checkArchive || !args.value) return;
    const change = draft.argumentsText === undefined ? patch : { ...patch, launchArguments: args.value };
    void action.run(async () => {
      try {
        if (pathsChanged && !locations) {
          setLocations(await api.reviewLocalGameLocations(instanceId, change, original.revision));
          return;
        }
        if (locations) await api.updateLocalGameSettings(instanceId, change, original.revision, locations.revision);
        else await api.updateLocalGameSettings(instanceId, change, original.revision);
        setDraft(undefined);
        setSaved(locations ? 'locations' : 'settings');
        refresh(
          change.executable !== undefined ||
            change.workingDirectory !== undefined ||
            change.launchArguments !== undefined,
        );
      } finally {
        if (locations) setLocations(undefined);
        reload();
      }
    });
  }

  const failure = stale
    ? 'Settings changed while you were editing. Discard this draft to review the latest settings.'
    : action.error;

  const controls = (
    <div className="grid min-w-0 gap-2">
      {patch.executable && (
        <p className="muted">
          Launcher will scan this folder to check whether another installation already uses the program.
        </p>
      )}
      {pathsChanged && action.pending && <Pending>Checking game locations…</Pending>}
      <Failure error={failure} reveal />
      {saved === 'settings' && !loading && <p role="status">Settings saved.</p>}
      <div className="actions">
        <Button id={id + '-review'} type="submit" disabled={locked || loading || !draft || invalid}>
          {pathsChanged ? 'Review locations' : 'Save settings'}
        </Button>
        {draft && (
          <Button
            type="button"
            variant="outline"
            disabled={action.pending}
            onClick={() => void action.run(async () => setDraft(undefined))}
          >
            Discard draft
          </Button>
        )}
      </div>
    </div>
  );

  if (locations)
    return (
      <div className="grid min-w-0 max-w-3xl gap-4">
        <LocationChanges original={original} patch={patch} locations={locations} instanceId={instanceId} />
        {locations.archiveUnchecked && (
          <FieldGroup className="gap-2">
            <p role="alert">
              Folder discovery skipped this program. Launcher couldn’t check whether an archived game uses it.
            </p>
            <Field orientation="horizontal">
              <Checkbox
                id={id + '-archive'}
                checked={!checkArchive}
                disabled={locked || loading}
                onCheckedChange={(checked) => setArchiveChecked(checked ? locations : undefined)}
              />
              <FieldLabel htmlFor={id + '-archive'}>
                I checked Archived instances and this is the right copy.
              </FieldLabel>
            </Field>
          </FieldGroup>
        )}
        {running && <p role="status">Close the game before changing its settings.</p>}
        <Failure error={failure} />
        <div className="actions">
          <Button disabled={locked || loading || checkArchive} onClick={() => submit()}>
            Save settings
          </Button>
          <Button
            variant="outline"
            disabled={action.pending}
            onClick={() => {
              setLocations(undefined);
              requestAnimationFrame(() => document.getElementById(id + '-review')?.focus());
            }}
          >
            Back to settings
          </Button>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} className="local-game-settings max-w-3xl">
      <FieldGroup>
        {saved === 'locations' && !loading && (
          <div ref={reveal} tabIndex={-1} className="actions">
            <p role="status">Locations saved. Check your progress before playing.</p>
            <Button type="button" size="sm" variant="outline" onClick={openSaves}>
              Open save history
            </Button>
          </div>
        )}
        {running && (
          <p role="status" className="muted">
            Close the game before changing its settings.
          </p>
        )}
        <div className="grid min-w-0 gap-2">
          <PathField
            name="Game executable"
            path={patch.executable ?? original.executable}
            disabled={locked}
            pick={() => pick('executable')}
          />
          {!patch.executable && original.issues.executable && <FieldError>{original.issues.executable}</FieldError>}
        </div>
        <div className="grid min-w-0 gap-2">
          <PathField
            name="Working folder"
            path={work}
            fallback="Game executable’s folder"
            disabled={locked}
            pick={() => pick('workingDirectory')}
            clear={() => update({ workingDirectory: null })}
          />
          {patch.workingDirectory === undefined && !(patch.executable && !work) && original.issues.workingDirectory && (
            <FieldError>{original.issues.workingDirectory}</FieldError>
          )}
        </div>
        <div className="grid min-w-0 gap-2">
          <PathField
            name="Save folder"
            path={save}
            fallback="saves in the working folder"
            disabled={locked}
            pick={() => pick('saveDirectory')}
            clear={() => update({ saveDirectory: null })}
          />
          {patch.saveDirectory === undefined && save && original.issues.saveDirectory && (
            <FieldError>{original.issues.saveDirectory}</FieldError>
          )}
          {!reviewed && (
            <p className="muted">
              Choose the folder where the game writes saves. Changing this setting does not move your progress.
              {save && (
                <>
                  {' '}
                  Protected play requires the <code>saves</code> folder beside the game executable.
                </>
              )}
            </p>
          )}
          {suggestion && ignored !== evidence && (
            <section aria-label="Detected saves" className="grid min-w-0 gap-2 border-l-2 pl-3 text-sm wrap-anywhere">
              <p>
                <strong>{suggestion.engine}</strong> · {suggestion.fileCount}{' '}
                {suggestion.fileCount === 1 ? 'file' : 'files'} in <bdi>{suggestion.selection.directory}</bdi>
              </p>
              <p className="muted">Matched {suggestion.evidence.join(' · ')}</p>
              {reviewed && (
                <>
                  <p>
                    Current · <bdi>{reviewed.current}</bdi>
                  </p>
                  <p>
                    Suggested · <bdi>{reviewed.proposed}</bdi>
                  </p>
                  <p>
                    Using this folder prevents protected play, which requires <code>saves</code> beside the game
                    executable. Changing this setting does not move your progress.
                  </p>
                  <p className="muted">
                    Only use a folder dedicated to this game. Nothing is uploaded. Clear this choice before restoring a
                    default-folder backup.
                  </p>
                </>
              )}
              <div className="actions">
                <Button
                  type="button"
                  size="sm"
                  variant={reviewed ? 'default' : 'outline'}
                  disabled={locked || loading}
                  onClick={reviewed ? applyFolder : reviewFolder}
                >
                  {reviewed ? 'Use save folder' : 'Review folder'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={action.pending}
                  onClick={() => {
                    setReview(undefined);
                    setIgnored(evidence);
                  }}
                >
                  Ignore for now
                </Button>
              </div>
            </section>
          )}
          {!draft && settings.defaultSaveDirectory && !suggestion && !loading && !running && (
            <p className="muted">No alternative save folder recognized. Check again after saving in the game.</p>
          )}
          {!draft && settings.defaultSaveDirectory && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="justify-self-start"
              disabled={locked || loading}
              onClick={() => {
                setReview(undefined);
                setIgnored(undefined);
                void action.run(async () => reload());
              }}
            >
              Check for saves again
            </Button>
          )}
        </div>
        {pathsChanged && controls}
        <div className="grid gap-2">
          <InstanceNameField
            id={id + '-name'}
            value={name}
            change={(value) => update({ name: value })}
            disabled={locked}
          />
          {!name.trim() && <FieldError>Enter a game name.</FieldError>}
        </div>
        <InstallSourceField
          search={api.searchInstallPlatforms}
          value={patch.installSource === undefined ? original.installSource : patch.installSource}
          change={(installSource) => update({ installSource })}
          disabled={locked}
        />
        <InstanceSubjectField
          search={api.searchInstallGames}
          id={id + '-subject'}
          value={(patch.subjectId === undefined ? original.subjectId : patch.subjectId) ?? ''}
          change={(value) => update({ subjectId: value || null })}
          disabled={locked}
        />
        <Field data-disabled={locked || undefined}>
          <FieldLabel htmlFor={id + '-args'}>Launch arguments (optional)</FieldLabel>
          <Textarea
            id={id + '-args'}
            name="launchArguments"
            className="max-h-56 font-mono"
            spellCheck={false}
            placeholder={'--windowed\n--profile\nPlayer One'}
            value={argumentsText}
            disabled={locked}
            aria-invalid={!!argumentsError}
            aria-describedby={id + '-help'}
            onChange={(event) => update({}, event.target.value)}
          />
          <FieldDescription id={id + '-help'}>
            Enter one argument per line. Spaces stay together without surrounding quotes. Arguments are stored on this
            device. Leave out passwords.
          </FieldDescription>
          {argumentsError && <FieldError>{argumentsError}</FieldError>}
          {(argumentsText || argumentsError) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-start"
              disabled={locked}
              onClick={() => update({}, '')}
            >
              Clear arguments
            </Button>
          )}
        </Field>
        {!pathsChanged && controls}
      </FieldGroup>
    </form>
  );
}
