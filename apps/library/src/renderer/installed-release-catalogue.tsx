import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Identifier } from './identifier';
import type { InstalledOpenSourceRelease, Instance, OpenSourceArtifactIdentity } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { useGameText } from './game-text';
import { formatSize } from './file-size';
import { gameChannels, type GameUpdateChannel } from '@rezics/launcher-contract';
import { Failure, Pager, Pending, useAction, useCatalogueRead, usePaging } from './actions';
import { OpenSourceReleaseReview, openSourceTarget, type OpenSourceReviewApi } from './open-source-release-review';

type InstalledReleaseApi = Pick<DesktopApi, 'readInstalledOpenSourceRelease'> & OpenSourceReviewApi;

function describeBuild(artifact: OpenSourceArtifactIdentity) {
  return `${openSourceTarget(artifact)} · ${formatSize(artifact.size)}`;
}

export function InstalledReleaseCatalogue({
  api,
  instance,
  back,
  backLabel,
  copies = [],
  setChannel,
  inDialog = false,
  onInstall,
}: {
  api: InstalledReleaseApi;
  instance: Instance;
  back: () => void;
  backLabel?: string;
  copies?: Instance[];
  setChannel?: DesktopApi['setGameUpdateChannel'];
  inDialog?: boolean;
  onInstall?: (instance: Instance) => void;
}) {
  const t = useGameText();
  const installedStatus: Record<InstalledOpenSourceRelease['status'], string> = {
    published: t('The exact installed build is still listed.', '已安装的版本仍在发布。', '已安裝的版本仍在發行。'),
    'metadata-changed': t(
      'The catalogue entry differs from the installed build.',
      '目录中的版本与已安装的版本不同。',
      '目錄中的版本與已安裝的版本不同。',
    ),
    unknown: t(
      'The catalogue could not confirm whether the installed release is still listed.',
      '无法确认已安装的版本是否仍在发布。',
      '無法確認已安裝的版本是否仍在發行。',
    ),
    unavailable: t(
      'The installed release is no longer listed in the REZICS catalogue.',
      '已安装的版本已从 REZICS 目录下架。',
      '已安裝的版本已從 REZICS 目錄下架。',
    ),
  };

  const change = useAction();
  const channels: Record<GameUpdateChannel, string> = {
    stable: t('Stable', '稳定版', '穩定版'),
    preview: t('Preview', '预览版', '預覽版'),
    test: t('Test', '测试版', '測試版'),
    pinned: t('Pin this version', '固定此版本', '固定此版本'),
  };
  const otherCopies = copies.filter(
    (item) =>
      item.id !== instance.id && item.openSource && item.openSource.packageId === instance.openSource?.packageId,
  );
  const paging = usePaging();
  const { cursor } = paging;
  const load = useCallback(() => api.readInstalledOpenSourceRelease(instance.id, cursor), [api, cursor, instance.id]);
  const scope = useMemo(() => ({ api, instanceId: instance.id }), [api, instance.id]);
  const read = useCatalogueRead(load, scope, inDialog ? 'cover' : 'activity');
  const result = read.error ? undefined : read.data;
  const installed = read.data?.installed;
  const replacements = onInstall && result?.status !== 'unknown' ? result?.replacements : undefined;
  const nextCursor = replacements?.nextCursor;
  const [selected, setSelected] = useState<string>();
  const returnFocus = useRef<HTMLButtonElement>(null);

  function closeReview() {
    returnFocus.current?.focus();
    setSelected(undefined);
  }

  return (
    <div className="stack">
      <div className="section-heading">
        <h3 className="wrap-anywhere">
          {instance.name}
          {t(' installed release', ' 已安装的版本', ' 已安裝的版本')}
        </h3>
        <Button variant="outline" onClick={back}>
          {backLabel ?? t('Back to game', '返回游戏', '返回遊戲')}
        </Button>
      </div>
      {installed && (
        <dl className="grid min-w-0 gap-2 text-sm">
          <div className="wrap-anywhere">
            <dt className="muted">{t('Installed version', '已安装版本', '已安裝版本')}</dt>
            <dd>
              {installed.version} · {describeBuild(installed.artifact)}
            </dd>
          </div>
          <div className="wrap-anywhere">
            <dt className="sr-only">{t('Installed release', '已安装的发行版本', '已安裝的發行版本')}</dt>
            <dd>
              <NativeDisclosure
                label={t(
                  'Verify installed release and SHA-256',
                  '核对已安装版本和 SHA-256',
                  '核對已安裝版本和 SHA-256',
                )}
              >
                <p>
                  {t('Package', '软件包', '套件')}{' '}
                  <Identifier full value={installed.packageId} label={t('Package', '软件包', '套件')} />
                </p>
                <p>
                  {t('Release', '版本', '版本')}{' '}
                  <Identifier full value={installed.releaseId} label={t('Release', '版本', '版本')} />
                </p>
                <p>
                  SHA-256 <Identifier full value={installed.artifact.sha256} label="SHA-256" />
                </p>
              </NativeDisclosure>
            </dd>
          </div>
        </dl>
      )}
      {inDialog && read.pending && (
        <Pending>{t('Checking published releases…', '正在检查已发布版本…', '正在檢查已發行版本…')}</Pending>
      )}
      <Failure error={read.error} retry={read.reload} />
      {result?.status === 'unknown' ? (
        <Failure error={installedStatus.unknown} retry={read.reload} />
      ) : (
        result && (
          <p className="muted" role="status">
            {installedStatus[result.status]}
          </p>
        )
      )}
      {onInstall && otherCopies.length > 0 && (
        <section className="grid gap-2">
          <h4>{t('Switch installed version', '切换已安装版本', '切換已安裝版本')}</h4>
          {otherCopies.map((copy) => (
            <Button
              key={copy.id}
              variant="outline"
              className="h-auto justify-self-start whitespace-normal wrap-anywhere"
              onClick={() => onInstall(copy)}
            >
              {t('Open', '打开', '開啟')} {copy.openSource?.version} · {copy.openSource?.releaseId}
            </Button>
          ))}
        </section>
      )}
      {result && setChannel && (
        <section className="grid gap-2">
          <h4>{t('Update suggestions', '更新建议', '更新建議')}</h4>
          <div className="actions">
            {([...gameChannels, 'pinned'] as const).map((lane) => (
              <Button
                key={lane}
                size="sm"
                variant={result.updateChannel === lane ? 'default' : 'outline'}
                aria-pressed={result.updateChannel === lane}
                disabled={change.pending || read.pending}
                onClick={() =>
                  void change.run(async () => {
                    if (result.updateChannel === lane) return;
                    await setChannel(instance.id, lane);
                    paging.reset();
                    read.reload();
                  })
                }
              >
                {channels[lane]}
              </Button>
            ))}
          </div>
          <p className="muted">
            {t(
              'Install another version alongside this one. Each copy keeps its own saves. Mods and settings stay with the original.',
              '新版本单独安装，各版本保留各自存档。模组和设置不会迁移。',
              '新版本獨立安裝，各版本保留各自存檔。模組和設定不會移轉。',
            )}
          </p>
          {result.updateChannel === 'pinned' && (
            <p className="muted">
              {t(
                'Suggestions are off. You can still browse stable versions.',
                '已关闭建议，仍可浏览稳定版。',
                '已關閉建議，仍可瀏覽穩定版。',
              )}
            </p>
          )}
          <Failure error={change.error} />
        </section>
      )}
      {replacements === null && (
        <Failure
          error={t('Could not check compatible replacements.', '无法检查其他兼容版本。', '無法檢查其他相容版本。')}
          retry={read.reload}
        />
      )}
      {replacements && installed && onInstall && (
        <section className="stack" aria-labelledby="compatible-replacements" aria-busy={read.pending || undefined}>
          <h4 id="compatible-replacements">{t('Other compatible versions', '其他兼容版本', '其他相容版本')}</h4>
          {replacements.items.length === 0 && (
            <p className="muted">
              {cursor || replacements.nextCursor
                ? t('No compatible replacements on this page.', '本页没有其他兼容版本。', '本頁沒有其他相容版本。')
                : t(
                    'No compatible replacement is currently available.',
                    '目前没有其他兼容版本。',
                    '目前沒有其他相容版本。',
                  )}
            </p>
          )}
          <ul className="rows">
            {replacements.items
              .filter((item) => !otherCopies.some((copy) => copy.openSource?.releaseId === item.id))
              .map(({ id, version, publisher, provenance, artifact, changes, channel }) => (
                <li className="row-item" key={id}>
                  <div className="row-content">
                    <div className="row-text">
                      <strong>
                        {version} · {channels[channel ?? 'stable']} · <bdi>{id}</bdi>
                      </strong>
                      {result?.recommendation?.releaseId === id && (
                        <span className="text-sm font-semibold text-primary">
                          {t('Suggested for this installation', '为此安装推荐', '為此安裝推薦')}{' '}
                          {result.recommendation.notes}
                        </span>
                      )}
                      {changes && <p className="whitespace-pre-line wrap-anywhere">{changes}</p>}
                      <span className="muted">
                        {publisher} · {openSourceTarget(artifact)} · {t('Up to', '最多', '最多')}{' '}
                        {formatSize(artifact.size)}
                      </span>
                    </div>
                    <Button
                      ref={selected === id ? returnFocus : undefined}
                      variant="outline"
                      aria-label={t('Review version ', '查看版本 ', '檢視版本 ') + version + ' · ' + id}
                      aria-haspopup="dialog"
                      aria-disabled={selected === id || undefined}
                      disabled={read.pending || (selected !== undefined && selected !== id)}
                      onClick={() => setSelected(id)}
                    >
                      {t('Review install', '查看安装', '檢視安裝')}
                    </Button>
                  </div>
                  {selected === id && (
                    <OpenSourceReleaseReview
                      api={api}
                      packageId={installed.packageId}
                      releaseId={id}
                      cancel={closeReview}
                      done={onInstall}
                    />
                  )}
                  <NativeDisclosure
                    label={t('Verify source and SHA-256', '核对来源和 SHA-256', '核對來源和 SHA-256')}
                    className="muted mb-2 wrap-anywhere"
                  >
                    <p>
                      {provenance.license} · {provenance.repository} · <code>{provenance.commit}</code>
                    </p>
                    <p>
                      {t('Release', '版本', '版本')} <Identifier value={id} full label={t('Release', '版本', '版本')} />
                    </p>
                    <p>
                      SHA-256 <Identifier full value={artifact.sha256} label="SHA-256" />
                    </p>
                  </NativeDisclosure>
                </li>
              ))}
          </ul>
        </section>
      )}
      {!selected && !read.pending && (cursor || nextCursor) && (
        <Pager
          cursor={cursor}
          previous={paging.previous}
          next={nextCursor ? () => paging.next(nextCursor) : undefined}
        />
      )}
    </div>
  );
}
