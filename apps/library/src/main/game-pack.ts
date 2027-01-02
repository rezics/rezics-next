import { gamePackVersion } from '@rezics/launcher-contract';
import { ManualModError, reviewShopGamePack, type Launcher, type ShopGamePack } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { packGames, type GamePackApi } from '../shared/game-pack';
import type { GameText } from '../shared/game-text';
import type { DesktopRpcHandlers, PickOpenPath } from './rpc-types';

export type ApprovePack = (message: string, detail: string, accept: string) => Promise<boolean>;
type Game = Pick<Launcher, 'localGamePackTarget' | 'installLocalGamePack'>;
type Run = <T>(work: (signal: AbortSignal) => Promise<T>) => Promise<T>;

export function gamePackDesktop(core: Game, pick: PickOpenPath, approve: ApprovePack, run: Run, t: GameText) {
  const stale = () =>
    new ManualModError(
      t(
        'Review the receipt, ZIP and closed game installation again.',
        '请关闭游戏并重新核对收据、ZIP 和安装位置。',
        '請關閉遊戲並重新確認收據、ZIP 和安裝位置。',
      ),
    );
  let pending:
    | { ticket: string; id: string; settingsRevision: string; input: ShopGamePack; revision: string; detail: string }
    | undefined;
  let busy = false;
  function exclusive<T>(work: (signal: AbortSignal) => Promise<T>) {
    return run(async (signal) => {
      if (busy)
        throw new ManualModError(
          t('Finish the current game pack choice first.', '请先完成当前的游戏包选择。', '請先完成目前的遊戲包選擇。'),
        );
      busy = true;
      try {
        return await work(signal);
      } finally {
        busy = false;
      }
    });
  }

  const handlers: Pick<DesktopRpcHandlers, keyof GamePackApi> = {
    chooseGamePack: (id, game, gameVersion, ...extra) =>
      exclusive(async (signal) => {
        pending = undefined;
        if (
          extra.length ||
          typeof id !== 'string' ||
          !id ||
          id.length > 128 ||
          (game !== 'factorio' && game !== 'mindustry' && game !== 'terraria') ||
          typeof gameVersion !== 'string' ||
          !gamePackVersion(game, gameVersion)
        )
          throw stale();
        const settings = await core.localGamePackTarget(id).catch(() => {
          throw new ManualModError(
            t(
              'Close the game and choose a working local installation with its original files.',
              '请关闭游戏，选择包含原始文件、可正常使用的本机安装。',
              '請關閉遊戲，選取含原始檔案、可正常使用的本機安裝。',
            ),
          );
        });
        const { name, folder } = packGames[game];
        signal.throwIfAborted();
        const receipt = await pick({
          title: t('Choose the private shop pack receipt', '选择商店游戏包的私人收据', '選取商店遊戲包的私人收據'),
          properties: ['openFile', 'noResolveAliases'],
          filters: [{ name: t('Shop receipt', '商店收据', '商店收據'), extensions: ['json'] }],
        });
        if (!receipt || signal.aborted) return null;
        const file = await pick({
          title: t('Choose the ZIP from that download', '选择与收据对应的 ZIP 文件', '選取與收據相符的 ZIP 檔案'),
          properties: ['openFile', 'noResolveAliases'],
          filters: [{ name: t('Game pack', '游戏包', '遊戲包'), extensions: ['zip'] }],
        });
        if (!file || signal.aborted) return null;
        const root = await pick({
          title: t(
            `Choose the ${name} data folder containing ${folder}`,
            `选择包含 ${folder} 的 ${name} 数据目录`,
            `選取含有 ${folder} 的 ${name} 資料夾`,
          ),
          properties: ['openDirectory', 'noResolveAliases'],
        });
        if (!root || signal.aborted) return null;
        const input: ShopGamePack = { receipt, file, root, game, gameVersion };
        const { receipt: offer, preview } = await reviewShopGamePack(input).catch(() => {
          throw new ManualModError(
            t(
              `Check the completed receipt, ZIP checksum, ${name} version and existing ${folder} folder. A matching pack may already be installed.`,
              `请核对完整收据、ZIP 摘要、${name} 的版本和已有的 ${folder} 目录。相同的游戏包可能已安装。`,
              `請確認完整收據、ZIP 摘要、${name} 版本和既有的 ${folder} 資料夾。相同的遊戲包可能已安裝。`,
            ),
          );
        });
        signal.throwIfAborted();
        const { source, license } = offer;
        const { title, version, sha256, size, payload } = preview;
        const ticket = randomUUID();
        const detail = [
          t('Installation', '安装位置', '安裝位置') + ` · ${settings.name}\n${settings.executable}`,
          t('Private receipt', '私人收据', '私人收據') +
            `\n${receipt}\n${source.kind === 'order' ? t('Order ', '订单 ', '訂單 ') + source.orderId : t('Subscription ', '订阅 ', '訂閱 ') + source.subscriptionId}`,
          t('Source ZIP', '来源 ZIP', '來源 ZIP') + `\n${file}`,
          t('New file', '新文件', '新檔案') + `\n${join(preview.directory, preview.name)}`,
          t(
            `Confirm this is the data folder for ${name} ${gameVersion}. The game may load the pack automatically next time it starts.`,
            `请确认这是 ${name} ${gameVersion} 的数据目录。下次启动时游戏可能会自动加载此包。`,
            `請確認這是 ${name} ${gameVersion} 的資料夾。下次啟動時遊戲可能會自動載入這個遊戲包。`,
          ),
          t(
            `Install only if your rights under ${license.name} are current. Library cannot verify access from a local receipt.`,
            `仅在 ${license.name} 授权仍有效时安装。Library 无法通过本机收据确认当前权限。`,
            `僅在 ${license.name} 授權仍有效時安裝。Library 無法透過本機收據確認目前權限。`,
          ),
        ].join('\n\n');
        pending = { ticket, id, input, settingsRevision: settings.revision, revision: preview.revision, detail };
        return {
          ticket,
          id: offer.id,
          targetId: offer.targetId,
          title: offer.title,
          version: offer.version,
          requires: offer.requires,
          license,
          source: source.kind,
          ...(source.kind === 'period' && { endsAt: source.endsAt }),
          pack: { game, gameVersion, name: preview.name, title, version, sha256, size, payload },
        };
      }),
    finishGamePack: (ticket, confirm, ...extra) =>
      exclusive(async (signal) => {
        if (!pending || extra.length || pending.ticket !== ticket || typeof confirm !== 'boolean') throw stale();
        const { id, input, settingsRevision, revision, detail } = pending;
        pending = undefined;
        if (
          !confirm ||
          !(await approve(
            t('Install this game pack?', '安装此游戏包？', '安裝這個遊戲包？'),
            detail,
            t('Install pack', '安装游戏包', '安裝遊戲包'),
          )) ||
          signal.aborted
        )
          return false;
        await core.installLocalGamePack(id, settingsRevision, input, revision, signal).catch(() => {
          throw stale();
        });
        return true;
      }),
  };
  return {
    handlers,
    abandon() {
      pending = undefined;
    },
  };
}
