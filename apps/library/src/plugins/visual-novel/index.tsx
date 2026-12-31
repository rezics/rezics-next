import { LastLaunchFailure } from '../launch-diagnostics';
import { VisualNovelCollection } from './collection';
import { LaunchPresetContext, VisualNovelPresetsPanel, VisualNovelSetup } from './presets';
import {
  visualNovelPlugin,
  type Instance,
  type VisualNovelSettings,
  type VisualNovelSettingsPatch,
} from '@rezics/launcher-contract';
import type { ReadingIndex } from '../../renderer/library/model/library-model';
import { ReadingProgress } from './reading-progress';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { BookOpen } from 'lucide-react';
import { Suspense, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { InstallSourceField, InstanceNameField, PathField } from '../../renderer/instance-fields';
import { useOfflineMode } from '../../renderer/library-mode';
import type { DesktopApi, Picker } from '../../shared/desktop';
import { visualNovelImport, VisualNovelSubjectPicker } from './import';
import { InspectionSummary } from './inspection';
import { VisualNovelJournalPanel } from './journal';
import { VisualNovelCatalogPanel } from './catalog';

type SettingsApi = Pick<
  DesktopApi,
  | 'pickPath'
  | 'readVisualNovelSettings'
  | 'updateVisualNovelSettings'
  | 'searchInstallPlatforms'
  | 'searchVisualNovelSubjects'
  | 'cancelVisualNovelSubjectSearch'
  | 'readLinkedVisualNovelSubject'
  | 'onInstalledChanged'
>;

type ReadSettingsApi = Pick<SettingsApi, 'readVisualNovelSettings' | 'onInstalledChanged'>;

function useVisualNovelSettings(api: ReadSettingsApi, id: string) {
  const checks = useContext(LaunchPresetContext)?.checks;
  const remote = useRemote(useCallback(() => api.readVisualNovelSettings(id), [api, id]));
  const reload = remote.reload;
  const lastCheck = useRef(checks);
  useEffect(() => {
    if (lastCheck.current !== checks) reload();
    lastCheck.current = checks;
  }, [checks, reload]);
  useEffect(() => api.onInstalledChanged(reload), [api, reload]);
  return remote;
}

function VisualNovelOverview({
  api,
  instance,
  selectPanel,
  journals,
}: {
  journals?: ReadingIndex | undefined;
  api: ReadSettingsApi;
  instance: Instance;
  selectPanel: (panel: string, focus: string) => void;
}) {
  const info = useVisualNovelSettings(api, instance.id);
  return (
    <>
      <ReadingProgress instance={instance} journals={journals} selectPanel={selectPanel} />
      <section className="stack" aria-labelledby="vn-installation">
        <div className="section-heading">
          <h2 id="vn-installation">Local installation</h2>
          <Button size="sm" variant="outline" onClick={() => selectPanel('settings', 'game-panel-settings')}>
            Edit settings
          </Button>
        </div>
        {info.pending && <Pending>Inspecting the installation…</Pending>}
        <Failure error={info.error} retry={info.reload} />
        {info.data && <InspectionSummary report={info.data.metadata} saveFolderOverride={info.data.saveDirectory} />}
      </section>
    </>
  );
}

function VisualNovelSettingsPanel({
  api,
  instance,
  running,
  refresh,
  selectPanel,
  resolveLaunchIssue,
}: {
  resolveLaunchIssue: (kind: 'executable') => Promise<void>;
  selectPanel: (panel: string, focusId: string) => void;
  api: SettingsApi;
  instance: Instance;
  running: boolean;
  refresh: () => void;
}) {
  const id = 'vn-game-settings';
  const launch = useContext(LaunchPresetContext);
  const remote = useVisualNovelSettings(api, instance.id);
  return (
    <section className="stack" aria-labelledby={id}>
      <h2 id={id} tabIndex={-1}>
        Visual novel settings
      </h2>
      {remote.pending && !remote.data && <Pending>Loading game settings…</Pending>}
      <Failure error={remote.error} retry={remote.reload} />
      {!remote.pending && !remote.error && remote.data?.metadata?.version && (
        <p className="muted wrap-anywhere">
          Game version · <bdi>{remote.data.metadata.version}</bdi>
        </p>
      )}
      {remote.data && (
        <VisualNovelForm
          key={instance.id}
          api={api}
          instance={instance.id}
          settings={remote.data}
          openPresets={() => selectPanel('presets', 'vn-launch-presets')}
          running={running}
          refresh={(locationChanged) => {
            if (locationChanged) void resolveLaunchIssue('executable');
            launch?.read.reload();
            remote.reload();
            refresh();
          }}
        />
      )}
    </section>
  );
}

function edited(value: string | null | undefined, saved: string | undefined) {
  return value === undefined ? saved : (value ?? undefined);
}

function VisualNovelForm({
  api,
  instance,
  settings,
  openPresets,
  running,
  refresh,
}: {
  api: SettingsApi;
  instance: string;
  settings: VisualNovelSettings;
  openPresets: () => void;
  running: boolean;
  refresh: (locationChanged: boolean) => void;
}) {
  const launch = useContext(LaunchPresetContext);
  const fields = useId();
  const [draft, setDraft] = useState<{ patch: VisualNovelSettingsPatch; revision: string }>();
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const stale = draft !== undefined && draft.revision !== settings.revision;
  const locked = running || action.pending || stale;
  const patch = draft?.patch ?? {};
  const name = patch.name ?? settings.name;
  const work = edited(patch.workingDirectory, settings.workingDirectory);
  const save = edited(patch.saveDirectory, settings.saveDirectory);
  const moving = patch.executable !== undefined && patch.executable !== settings.executable;
  const saveIssue = launch?.read.data?.saveIssue;
  const saveName = edited(patch.renpySaveName, settings.renpySaveName) ?? '';
  const detectedSaveFolder =
    patch.executable === undefined && patch.workingDirectory === undefined && patch.renpySaveName === undefined
      ? (settings.metadata?.detectedSaveDirectory ?? settings.metadata?.gameSaveDirectory)
      : undefined;
  const subject = edited(patch.subjectId, settings.subjectId) ?? '';
  const offline = useOfflineMode();
  const savedSubject = settings.subjectId;
  const linked = useRemote(
    useCallback(
      () => (!offline && savedSubject ? api.readLinkedVisualNovelSubject(instance) : Promise.resolve(null)),
      [api, instance, savedSubject, offline],
    ),
  );

  function update(change: VisualNovelSettingsPatch) {
    setSaved(false);
    setDraft((previous) => ({
      patch: { ...previous?.patch, ...change },
      revision: previous?.revision ?? settings.revision,
    }));
  }

  function pick(field: Picker) {
    void action.run(async () => {
      const value = await api.pickPath(field);
      if (value) update({ [field]: value });
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !draft) return;
    void action.run(async () => {
      let locationChanged = false;
      try {
        await api.updateVisualNovelSettings(
          instance,
          {
            ...patch,
            ...(patch.renpySaveName !== undefined && { renpySaveName: patch.renpySaveName?.trim() || null }),
            ...(patch.subjectId !== undefined && { subjectId: patch.subjectId?.trim() || null }),
          },
          draft.revision,
        );
        locationChanged = patch.executable !== undefined || patch.workingDirectory !== undefined;
        setDraft(undefined);
        setSaved(true);
      } finally {
        refresh(locationChanged);
      }
    });
  }

  return (
    <form className="form vn-settings" onSubmit={submit}>
      <FieldGroup>
        {running && (
          <p role="status" className="muted">
            Close the visual novel before changing its settings.
          </p>
        )}
        {(launch?.directIssue || moving) && (
          <p className="muted wrap-anywhere">
            Choose the original game file for this edition. Its journal and backups stay here. Check custom folders and
            review any patch presets after the move.
          </p>
        )}
        <InstanceNameField
          id={fields + '-name'}
          value={name}
          change={(value) => update({ name: value })}
          disabled={locked}
        />
        <InstallSourceField
          search={api.searchInstallPlatforms}
          value={patch.installSource === undefined ? settings.installSource : patch.installSource}
          change={(installSource) => update({ installSource })}
          disabled={locked}
        />
        <PathField
          name="Game executable"
          path={patch.executable ?? settings.executable}
          disabled={locked}
          pick={() => pick('executable')}
        />
        {moving && (
          <p className="muted wrap-anywhere">
            Previous executable · <bdi>{settings.executable}</bdi>
          </p>
        )}
        <PathField
          name="Working folder (optional)"
          path={work}
          fallback="Game executable’s folder"
          disabled={locked}
          pick={() => pick('workingDirectory')}
          clear={() => update({ workingDirectory: null })}
        />
        <PathField
          name="Save folder (optional)"
          path={save}
          fallback={
            settings.metadata?.engine === 'tyrano' || settings.metadata?.engine === 'nscripter'
              ? 'Choose a save folder to enable backups'
              : (detectedSaveFolder ?? 'Detected save folders')
          }
          disabled={locked}
          pick={() => pick('saveDirectory')}
          clear={() => update({ saveDirectory: null })}
        />
        {patch.saveDirectory === undefined && saveIssue && (
          <p className="text-sm text-destructive">
            {saveIssue} Choose the new folder or clear the selection to use game detection. This does not move saves.
          </p>
        )}
        {!save && ([undefined, 'unknown', 'renpy'].includes(settings.metadata?.engine) || settings.renpySaveName) && (
          <Field>
            <FieldLabel htmlFor={fields + '-save'}>Ren’Py save folder name (optional)</FieldLabel>
            <Input
              id={fields + '-save'}
              maxLength={120}
              value={saveName}
              disabled={locked}
              placeholder={settings.metadata?.saveName}
              onChange={(event) => update({ renpySaveName: event.target.value || null })}
            />
          </Field>
        )}
        <p className="muted">
          Future backups and restores use these save settings. Earlier backups stay in Save history.
        </p>
        {offline && subject && <p className="muted">Linked REZICS game · {subject}</p>}
        {!offline && (
          <Suspense fallback={<Pending>Loading REZICS search…</Pending>}>
            <VisualNovelSubjectPicker
              api={api}
              subjectId={subject}
              linkedSubject={linked.data ?? undefined}
              detectedTitle={settings.metadata?.title}
              change={(value) => update({ subjectId: value || null })}
              disabled={locked}
            />
          </Suspense>
        )}
        {!offline && subject && subject === savedSubject && (
          <>
            <Failure error={linked.error} retry={linked.reload} />
            {!linked.pending && linked.data === null && !linked.error && (
              <p className="muted">No public game title is available. Your REZICS link is saved.</p>
            )}
          </>
        )}
        <Failure error={action.error} />
        {stale && (
          <Failure error="Settings changed while you were editing. Discard your draft to review the current settings." />
        )}
        {saved && <p role="status">Settings saved.</p>}
        {saved && !launch?.read.pending && !launch?.read.error && !launch?.directIssue && launch?.active?.issue && (
          <div className="actions">
            <p className="muted wrap-anywhere">
              <bdi>{launch.active.label}</bdi> needs a new review before Play.
            </p>
            <Button variant="outline" type="button" onClick={openPresets}>
              Review preset paths
            </Button>
          </div>
        )}
        <div className="actions">
          <Button type="submit" disabled={locked || !name.trim() || !Object.keys(patch).length}>
            Save settings
          </Button>
          {draft && (
            <Button type="button" variant="outline" disabled={action.pending} onClick={() => setDraft(undefined)}>
              Discard draft
            </Button>
          )}
        </div>
      </FieldGroup>
    </form>
  );
}

export const visualNovelFrontend = {
  manifest: visualNovelPlugin,
  collectionSummary: VisualNovelCollection,
  localImport: visualNovelImport,
  panels: {
    overview: { label: 'Overview', Component: VisualNovelOverview },
    journal: { label: 'Reading journal', Component: VisualNovelJournalPanel },
    catalog: { label: 'Catalog', Component: VisualNovelCatalogPanel },
    presets: { label: 'Launch presets', Component: VisualNovelPresetsPanel },
    settings: { label: 'Settings', Component: VisualNovelSettingsPanel },
  },
  instance: {
    Icon: BookOpen,
    LaunchSetup: VisualNovelSetup,
    LaunchRecovery: LastLaunchFailure,
    canLaunch: () => true,
    metadata: () => ['Visual novel'],
  },
};
