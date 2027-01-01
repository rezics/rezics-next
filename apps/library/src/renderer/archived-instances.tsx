import type { Instance } from '@rezics/launcher-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft } from 'lucide-react';
import { useGameText } from './game-text';
import { GameStorage, type StorageApi } from './game-storage';
import { OpenSourceReleaseReview, type OpenSourceReviewApi } from './open-source-release-review';
import { useEffect, useMemo, useState } from 'react';
import { editionNames } from './library/model/library-model';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { installationMetadata } from './library/shelf/installed-games';

type ArchivedApi = OpenSourceReviewApi &
  StorageApi &
  Pick<
    DesktopApi,
    | 'listArchivedInstances'
    | 'setLocalGameArchived'
    | 'restoreArchivedMinecraft'
    | 'deleteArchivedMinecraft'
    | 'onInstalledChanged'
  >;

export function ArchivedInstances({
  api,
  back,
  openInstance,
}: {
  api: ArchivedApi;
  back: () => void;
  openInstance: (value: Instance) => void;
}) {
  const t = useGameText();
  const [install, setInstall] = useState<Instance['openSource']>();
  const instances = useRemote(api.listArchivedInstances);
  const editions = useMemo(() => editionNames(instances.data ?? []), [instances.data]);
  const reload = instances.reload;
  useEffect(() => api.onInstalledChanged(reload), [api, reload]);
  const action = useAction();
  return (
    <section className="stack">
      <div>
        <Button variant="ghost" onClick={back}>
          <ArrowLeft aria-hidden="true" data-icon="inline-start" />
          {t('Installed', '已安装', '已安裝')}
        </Button>
      </div>
      <h1>{t('Archived instances', '归档实例', '封存的執行個體')}</h1>
      {install && (
        <OpenSourceReleaseReview
          api={api}
          packageId={install.packageId}
          releaseId={install.releaseId}
          cancel={() => setInstall(undefined)}
          done={openInstance}
        />
      )}
      <Failure error={instances.error} retry={instances.reload} />
      <Failure error={action.error} />
      {instances.pending && <Pending>{t('Reading archive…', '正在读取归档…', '正在讀取封存清單…')}</Pending>}
      {instances.data?.length === 0 && (
        <EmptyState headingLevel={2} title={t('No archived instances', '没有归档实例', '沒有封存的執行個體')} />
      )}
      <ul className="rows">
        {instances.data?.map((instance) => (
          <li
            key={instance.kind === 'minecraft' ? `${instance.id}:${instance.revision}` : instance.id}
            className="row-item"
          >
            <div className="row-content">
              <p className="row-text">
                <strong>{instance.name}</strong>
                <MetaLine className="muted" items={installationMetadata(instance, editions.get(instance.id), t)} />
              </p>
              <div className="actions">
                {instance.storageCleanup ? (
                  <GameStorage instance={instance} api={api} disabled={action.pending} done={reload} />
                ) : instance.removed === 'uninstalled' && instance.openSource ? (
                  <Button size="sm" variant="outline" onClick={() => setInstall(instance.openSource)}>
                    {t('Reinstall', '重新安装', '重新安裝')} · <bdi>{instance.openSource.releaseId}</bdi>
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={
                      editions.has(instance.id)
                        ? t('Restore instance · ', '恢复实例 · ', '復原執行個體 · ') +
                          instance.name +
                          ' · ' +
                          editions.get(instance.id)
                        : undefined
                    }
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        const restored =
                          instance.kind === 'minecraft'
                            ? await api.restoreArchivedMinecraft(instance.id)
                            : (await api.setLocalGameArchived(instance.id, false)).instance;
                        openInstance(restored);
                      })
                    }
                  >
                    {instance.removed === 'unlinked'
                      ? t('Relink game', '重新关联游戏', '重新連結遊戲')
                      : t('Restore instance', '恢复实例', '復原執行個體')}
                  </Button>
                )}
                {instance.kind === 'minecraft' && (
                  <ConfirmAction
                    label={t('Delete permanently', '永久删除', '永久刪除')}
                    title={
                      t('Delete ', '删除 ', '刪除 ') +
                      [instance.name, editions.get(instance.id)].filter(Boolean).join(' · ') +
                      '?'
                    }
                    description={t(
                      'This permanently deletes the archived instance, its worlds and backup history.',
                      '这将永久删除归档实例、其中的世界和备份历史。',
                      '這將永久刪除封存的執行個體、其中的世界和備份紀錄。',
                    )}
                    disabled={action.pending}
                    destructive
                    confirm={async () => {
                      await api.deleteArchivedMinecraft(instance.id, instance.revision);
                      instances.reload();
                    }}
                  />
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
