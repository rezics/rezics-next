import { useGameText } from '../../game-text';
import { installSourceLabel, type Instance } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { BookOpen, Box, Download, Heart, Play, Wrench } from 'lucide-react';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@rezics/ui/shadcn/dropdown-menu';
import { GameArt } from './library-covers';
import { installationLabel, readingMetadata } from '../model/library-model';
import type { LibraryState } from '../model/library-state';
import { ShelfCard, type CardPosition } from './shelf-card';
import { bundledInstancePresentation } from '../../../plugins/builtin-plugins';

export function GameIcon({ instance }: { instance: Instance }) {
  const Icon = bundledInstancePresentation(instance)?.Icon ?? (instance.kind === 'visual-novel' ? BookOpen : Box);
  return <Icon aria-hidden="true" />;
}

export function instanceMetadata(instance: Instance, includeSource = true, t?: import('../../game-text').GameText) {
  if (instance.openSource)
    return [t ? t('Open-source game', '开源游戏', '開源遊戲') : 'Open-source game', instance.openSource.version];
  const details = bundledInstancePresentation(instance)
    ?.metadata(instance)
    .filter((value) => value !== false) ?? [instance.kind === 'visual-novel' ? 'Visual novel' : 'Local game'];
  const labels = t
    ? details.map((item) =>
        item === 'Local game'
          ? t(item, '本地游戏', '本機遊戲')
          : item === 'Visual novel'
            ? t(item, '视觉小说', '視覺小說')
            : item === 'Not installed'
              ? t(item, '未安装', '未安裝')
              : item,
      )
    : details;
  const source = instance.installSource;
  return includeSource && source && source.platform !== 'unknown' ? [...labels, installSourceLabel(source)] : labels;
}

export function installationMetadata(
  instance: Instance,
  edition: string | undefined,
  t?: import('../../game-text').GameText,
) {
  const labels = instanceMetadata(instance, !edition, t);
  return edition && !labels.some((label) => label === edition) ? [...labels, edition] : labels;
}

const lastPlayedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function GameTile({
  instance,
  position,
  open,
  library,
  actions,
  primary,
}: {
  instance: Instance;
  position: CardPosition;
  open: (game: Instance) => void;
  library: LibraryState;
  actions: ReactNode;
  primary: { label: string; disabled: boolean; run: () => void };
}) {
  const t = useGameText();
  const display = new Map([
    ['Continue', t('Continue', '继续', '繼續')],
    ['Play', t('Play', '开始游戏', '開始遊戲')],
    ['Install', t('Install', '安装', '安裝')],
    ['Set up', t('Set up', '设置', '設定')],
    ['Preparing…', t('Preparing…', '正在准备…', '正在準備…')],
    ['Starting…', t('Starting…', '正在启动…', '正在啟動…')],
  ]);
  const favorite = library.index.favorites.has(instance.id);
  const edition = library.index.editionLabels.get(instance.id);
  const timestamp = library.index.lastPlayed[instance.id];
  const played = edition && instance.kind === 'local' && timestamp ? new Date(timestamp) : undefined;
  const label = installationLabel(instance.name, edition);
  const collection = library.current;
  return (
    <ShelfCard
      {...position}
      id={'installed-' + instance.id}
      game={instance}
      label={label}
      cover={<GameArt game={instance} compact={position.compact} deferred={position.deferred} />}
      open={() => open(instance)}
      primary={{
        ...primary,
        label: display.get(primary.label) ?? primary.label,
        icon:
          primary.label === 'Set up' ? (
            <Wrench />
          ) : primary.label === 'Install' ? (
            <Download />
          ) : primary.label === 'Continue' ? (
            <BookOpen />
          ) : (
            <Play />
          ),
      }}
      favorite={
        <Button
          className="ui-touch-target"
          size="icon-sm"
          variant="ghost"
          aria-pressed={favorite}
          title={
            favorite
              ? t('Unfavorite across workspaces', '在所有工作区取消收藏', '在所有工作區取消我的最愛')
              : t('Favorite across workspaces', '在所有工作区收藏', '在所有工作區加入我的最愛')
          }
          aria-label={
            (favorite ? t('Unfavorite ', '取消收藏 ', '取消我的最愛 ') : t('Favorite ', '收藏 ', '加入我的最愛 ')) +
            label
          }
          disabled={library.locked}
          onClick={() => library.membership('favorites', instance, !favorite)}
        >
          <Heart fill={favorite ? 'currentColor' : 'none'} />
        </Button>
      }
      actions={
        <>
          {actions}
          {actions && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('Across workspaces', '所有工作区', '所有工作區')}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => library.setDialog({ type: 'manage', game: instance })}>
              {t('Collections and cover', '收藏集和封面', '收藏集和封面')}
            </DropdownMenuItem>
            {collection && collection.mode !== 'dynamic' && (
              <DropdownMenuItem
                className="wrap-anywhere"
                disabled={library.locked}
                onClick={() => library.membership(collection.id, instance, false)}
              >
                {t('Remove from', '从收藏集移除', '從收藏集移除')} {collection.title}
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </>
      }
    >
      <strong>{instance.name}</strong>
      {edition && <small className="installation-id">{edition}</small>}
      <MetaLine
        className="muted"
        items={
          played && Number.isFinite(played.valueOf())
            ? [
                <time key="played" dateTime={played.toISOString()} title={played.toLocaleString()}>
                  {t('Last played', '上次游玩', '上次遊玩')} {lastPlayedDate.format(played)}
                </time>,
              ]
            : (readingMetadata(instance, library.index.journals, t) ?? instanceMetadata(instance, !edition, t))
        }
      />
    </ShelfCard>
  );
}
