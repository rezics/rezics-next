import type { Instance, MinecraftPreparation, SurfaceWidget } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Badge } from '@rezics/ui/shadcn/badge';
import { useCallback, useEffect } from 'react';
import { MinecraftAccount, type MinecraftAccountApi } from '../plugins/minecraft/account';
import type { LaunchProfileApi } from '../plugins/minecraft/launch-profiles';
import { MinecraftPreparationPanel, type ReadPreparationApi } from '../plugins/minecraft/preparation';
import { useGameText } from './game-text';
import { sessionSetupName } from '../plugins/visual-novel/presets';
import { ReadingProgress } from '../plugins/visual-novel/reading-progress';
import { InspectionSummary } from '../plugins/visual-novel/inspection';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useRemote } from './actions';
import { MinecraftModFolderPanel } from '../plugins/minecraft/mod-folder';

type WidgetApi = MinecraftAccountApi &
  LaunchProfileApi &
  ReadPreparationApi &
  Pick<
    DesktopApi,
    | 'startMinecraftPreparation'
    | 'readVisualNovelSettings'
    | 'onInstalledChanged'
    | 'readMinecraftModFolder'
    | 'openMinecraftModFolder'
    | 'onModFolderChanged'
    | 'setMinecraftManualModEnabled'
    | 'readSnapshotHistory'
    | 'onSaveHistoryChanged'
  >;

export type WidgetHost = {
  openMods?: (() => void) | undefined;
  journals?: import('./library/model/library-model').ReadingIndex | undefined;
  selectPanel: (panel: string, focusId: string) => void;
  api: WidgetApi;
  instance: Instance;
  running: boolean;
  sessionActive: boolean;
  preparation: MinecraftPreparation | undefined;
};

function NovelInstallation({ api, instance }: WidgetHost) {
  const { data, error, pending, reload } = useRemote(
    useCallback(() => api.readVisualNovelSettings(instance.id), [api, instance.id]),
  );
  useEffect(() => api.onInstalledChanged(reload), [api, reload]);
  return (
    <section className="grid gap-3" aria-labelledby="vn-installation">
      <h2 id="vn-installation">Local installation</h2>
      {pending && !data && <Pending>Inspecting the installation…</Pending>}
      <Failure error={error} retry={reload} />
      {data && <InspectionSummary report={data.metadata} saveFolderOverride={data.saveDirectory} />}
    </section>
  );
}

function ModFiles({ api, instance, sessionActive, openMods }: WidgetHost) {
  const { id } = instance;
  const { data, error, pending, reload } = useRemote(useCallback(() => api.readMinecraftModFolder(id), [api, id]));
  useEffect(
    () =>
      api.onModFolderChanged((changed) => {
        if (id === changed) reload();
      }),
    [api, id, reload],
  );
  return (
    <MinecraftModFolderPanel
      key={id}
      target={instance.name + ' · ' + id}
      folder={data}
      error={error}
      pending={pending}
      running={sessionActive}
      openMods={openMods}
      rescan={reload}
      open={() => api.openMinecraftModFolder(id)}
      setEnabled={(...args) => api.setMinecraftManualModEnabled(id, ...args)}
    />
  );
}

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function SaveHistory({ api, instance: { id } }: WidgetHost) {
  const t = useGameText();
  const { data, error, pending, reload } = useRemote(useCallback(() => api.readSnapshotHistory(id), [api, id]));
  useEffect(
    () =>
      api.onSaveHistoryChanged((changed) => {
        if (id === changed) reload();
      }),
    [api, id, reload],
  );
  return (
    <section className="grid min-w-0 gap-2 wrap-anywhere" aria-labelledby="saves-heading">
      <h2 id="saves-heading" tabIndex={-1}>
        Recent backups
      </h2>
      {pending && !data && <Pending>Reading backup history…</Pending>}
      <Failure error={error} retry={reload} />
      {data && (
        <>
          {data.issues.length > 0 && (
            <p role="alert">Some backups could not be read. Check the default view for details.</p>
          )}
          {data.snapshots.length === 0 && <p className="muted">No readable backups yet.</p>}
          <ul className="rows">
            {data.snapshots.slice(0, 5).map((snapshot) => (
              <li className="row-item row-content" key={snapshot.id}>
                <div className="row-text">
                  <strong>{snapshot.label || date.format(new Date(snapshot.createdAt))}</strong>
                  <MetaLine
                    className="muted"
                    items={[
                      snapshot.label && date.format(new Date(snapshot.createdAt)),
                      snapshot.files === 1 ? '1 file' : snapshot.files + ' files',
                      snapshot.minecraft?.version,
                      snapshot.visualNovelSession && sessionSetupName(snapshot.visualNovelSession, t),
                    ]}
                  />
                </div>
                {snapshot.pinned && <Badge variant="secondary">Pinned</Badge>}
              </li>
            ))}
          </ul>
          <p className="muted">Use the default view to create or restore a backup.</p>
        </>
      )}
    </section>
  );
}

/** Only host controls see these APIs or their results. No manifest value becomes a native request argument. */
export function SurfaceWidgetView({ id, host }: { id: SurfaceWidget; host: WidgetHost }) {
  const { instance, api } = host;
  switch (id) {
    case 'minecraft.installation':
      return instance.kind === 'minecraft' && instance.minecraft ? (
        <MinecraftPreparationPanel
          api={api}
          instanceId={instance.id}
          prepared={instance.minecraft.prepared}
          reviewVersion={() => host.selectPanel('version', 'minecraft-version-change-heading')}
          running={host.running}
          preparation={host.preparation}
        />
      ) : null;
    case 'minecraft.accounts':
      return instance.kind === 'minecraft' ? <MinecraftAccount api={api} instance={instance} /> : null;
    case 'minecraft.mod-files':
      if (instance.kind !== 'minecraft' || !instance.minecraft) return null;
      return instance.minecraft.loader === 'vanilla' ? (
        <p className="muted">Mods require a mod loader.</p>
      ) : (
        <ModFiles {...host} />
      );
    case 'visual-novel.progress':
      return <ReadingProgress {...host} />;
    case 'visual-novel.installation':
      return instance.kind === 'visual-novel' ? <NovelInstallation {...host} /> : null;
    case 'saves.history':
      return <SaveHistory {...host} />;
  }
}
