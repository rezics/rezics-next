import { useGameText } from './game-text';
import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import type { Instance } from '@rezics/launcher-contract';
import { usesProfileCollection } from '../plugins/thunderstore/workflow';
import type { DesktopApi } from '../shared/desktop';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { manualJobPageSize, type ManualModApi, type PortableModApi } from '../shared/manual-mods';
import { Failure, Pending, useRemote } from './actions';
import { PortableModList } from './portable-mod-list';
import { ManualModCollection } from './manual-mod-collection';

export type CollectionApi = ManualModApi & PortableModApi & Pick<DesktopApi, 'workbenchContext'>;

export function ManualModJobs({
  api,
  games,
  openGame,
  empty,
}: {
  empty: boolean;
  api: CollectionApi;
  games: Instance[];
  openGame(instance: Instance, panel: string, focusId?: string): void;
}) {
  const t = useGameText();
  const [portable, setPortable] = useState(false);
  const [target, setTarget] = useState<Instance>();
  const [offset, setOffset] = useState(0);
  const [job, select] = useState<string>();
  const read = useRemote(useCallback(() => api.listManualModJobs(offset), [api, offset]));
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previous = useRef<string>(undefined);
  const buttons = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (job && job !== previous.current) back.current?.focus();
    else if (job || read.pending) return;
    else if (previous.current) (buttons.current.get(previous.current) ?? heading.current)?.focus();
    previous.current = job;
  }, [job, read.pending]);
  if (read.error) return <Failure error={read.error} retry={read.reload} />;
  if (!read.data)
    return <Pending>{t('Reading mod file collections…', '正在读取模组文件集…', '正在讀取模組檔案集…')}</Pending>;
  const { entries, total } = read.data;
  const canChoose = games.some((game) => game.kind !== 'visual-novel');
  if (!job && !canChoose && !total)
    return empty ? <p className="muted">{t('No tasks yet.', '暂无任务。', '尚無工作。')}</p> : null;
  return (
    <section className="grid min-w-0 gap-2" aria-label={t('Mod file collections', '模组文件集', '模組檔案集')}>
      <div className="section-heading">
        <h2 tabIndex={-1} ref={heading}>
          {t('Mod file collections', '模组文件集', '模組檔案集')}
        </h2>
        {!job && canChoose && (
          <Button size="sm" variant="outline" onClick={() => setPortable(!portable)}>
            {portable
              ? t('Back to collections', '返回文件集', '返回檔案集')
              : t('Portable mod list', '便携模组清单', '可攜式模組清單')}
          </Button>
        )}
      </div>
      {portable ? (
        <PortableModList
          api={api}
          games={games}
          collect={(job, game) => {
            setTarget(game);
            select(job);
            setPortable(false);
            read.reload();
          }}
        />
      ) : job ? (
        <>
          <div className="actions">
            <Button
              size="sm"
              ref={back}
              variant="ghost"
              onClick={() => {
                select(undefined);
                read.reload();
              }}
            >
              <ArrowLeft aria-hidden="true" /> All collections
            </Button>
            <span className="muted">Collection {job.slice(0, 10)}</span>
            {games
              .filter(({ id }) => usesProfileCollection(api, id, job))
              .map((game) => (
                <Button
                  key={game.id}
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere"
                  onClick={() => openGame(game, 'thunderstore', 'mod-profiles')}
                >
                  Resume profile for <bdi>{game.name}</bdi>
                </Button>
              ))}
          </div>
          {target && (
            <div className="grid justify-items-start gap-1">
              <p className="muted">
                Export files for the usual import review. For managed mods, install the original release to preserve its
                identity.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere"
                onClick={() => openGame(target, target.minecraft ? 'mods' : 'workbench')}
              >
                Open {target.minecraft ? 'Mods' : 'Game extensions'} for <bdi>{target.name}</bdi>
              </Button>
            </div>
          )}
          <ManualModCollection
            api={api}
            job={job}
            onRemoved={() => {
              select(undefined);
              if (offset && entries.length === 1) setOffset(offset - manualJobPageSize);
              else read.reload();
            }}
          />
        </>
      ) : !total ? (
        <p className="muted">
          {t(
            'Start from a shared profile or compare a portable mod list to collect files on this device.',
            '从共享配置开始，或对比便携模组清单，在此设备上收集文件。',
            '從共用設定檔開始，或比對可攜式模組清單，在這部裝置上收集檔案。',
          )}
        </p>
      ) : (
        <>
          <ul className="rows min-w-0">
            {entries.map((entry) => (
              <li className="row-item row-content" key={entry.job}>
                <div className="row-text">
                  <strong>
                    <bdi>{entry.first || 'Unreadable collection'}</bdi>
                  </strong>
                  <span className="muted">
                    {entry.count > 0 && entry.saved + ' of ' + entry.count + ' saved · '}
                    Collection {entry.job.slice(0, 10)}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  ref={(node) => {
                    if (node) buttons.current.set(entry.job, node);
                    else buttons.current.delete(entry.job);
                  }}
                  aria-label={'Open collection ' + entry.job.slice(0, 10)}
                  onClick={() => {
                    setTarget(undefined);
                    select(entry.job);
                  }}
                >
                  Open collection
                </Button>
              </li>
            ))}
          </ul>
          <OffsetPageNavigation
            label="Mod collections"
            total={total}
            offset={offset}
            size={manualJobPageSize}
            onOffsetChange={setOffset}
            disabled={read.pending}
          />
        </>
      )}
    </section>
  );
}
