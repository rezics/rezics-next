import {
  localGameArgumentLimits,
  localGameArguments,
  type LocalGameSettings,
  type LocalGameSettingsPatch,
  type ProviderSaveReview,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState, type FormEvent } from 'react';
import { Failure, useAction } from '../renderer/actions';
import { InstallSourceField, InstanceNameField, InstanceSubjectField, PathField } from '../renderer/instance-fields';
import type { DesktopApi, Picker } from '../shared/desktop';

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
}: {
  api: Pick<
    DesktopApi,
    | 'pickPath'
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
  refresh: (launchChanged: boolean) => void;
}) {
  const id = useId();
  const action = useAction();
  const [draft, setDraft] = useState<Draft>();
  const [saved, setSaved] = useState(false);
  const [ignored, setIgnored] = useState<string>();
  const [review, setReview] = useState<ProviderSaveReview>();
  const original = draft?.original ?? settings;
  const suggestion = !draft && settings.defaultSaveDirectory ? settings.saveSuggestion : undefined;
  const evidence = suggestion?.selection.evidenceRevision;
  const reviewed = review && review.evidenceRevision === evidence ? review : undefined;
  const stale = original.revision !== settings.revision;
  const locked = running || action.pending || stale;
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
    setSaved(false);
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
    setSaved(false);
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
        setSaved(true);
        refresh(false);
      } finally {
        setReview(undefined);
        reload();
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || locked || loading || invalid || !args.value) return;
    const change = draft.argumentsText === undefined ? patch : { ...patch, launchArguments: args.value };
    void action.run(async () => {
      try {
        await api.updateLocalGameSettings(instanceId, change, original.revision);
        setDraft(undefined);
        setSaved(true);
        refresh(
          change.executable !== undefined ||
            change.workingDirectory !== undefined ||
            change.launchArguments !== undefined,
        );
      } finally {
        reload();
      }
    });
  }

  return (
    <form onSubmit={submit} className="max-w-3xl">
      <FieldGroup>
        {running && (
          <p role="status" className="muted">
            Close the game before changing its settings.
          </p>
        )}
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
          {pathsChanged && (
            <p role="status" className="muted">
              Backup history stays with this game. To restore a backup, use the same folder mode it used, default or
              custom.
            </p>
          )}
        </div>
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
        <Failure
          error={
            stale
              ? 'Settings changed while you were editing. Discard this draft to review the latest settings.'
              : action.error
          }
        />
        {saved && !loading && <p role="status">Settings saved.</p>}
        <div className="actions">
          <Button type="submit" disabled={locked || loading || !draft || invalid}>
            Save settings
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
      </FieldGroup>
    </form>
  );
}
