import { gamePackVersion } from '@rezics/launcher-contract';
import { ManualModError, reviewShopGamePack, type Launcher, type ShopGamePack } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { packGames, type GamePackApi } from '../shared/game-pack';
import type { DesktopRpcHandlers, PickOpenPath } from './rpc-types';

export type ApprovePack = (message: string, detail: string, accept: string) => Promise<boolean>;
type Game = Pick<Launcher, 'localGamePackTarget' | 'installLocalGamePack'>;
type Run = <T>(work: (signal: AbortSignal) => Promise<T>) => Promise<T>;
const stale = 'Review the receipt, ZIP and closed game installation again.';

export function gamePackDesktop(core: Game, pick: PickOpenPath, approve: ApprovePack, run: Run) {
  let pending:
    | { ticket: string; id: string; settingsRevision: string; input: ShopGamePack; revision: string; detail: string }
    | undefined;
  let busy = false;
  function exclusive<T>(work: (signal: AbortSignal) => Promise<T>) {
    return run(async (signal) => {
      if (busy) throw new ManualModError('Finish the current game pack choice first.');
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
          throw new ManualModError(stale);
        const settings = await core.localGamePackTarget(id).catch(() => {
          throw new ManualModError('Close the game and choose a working local installation with its original files.');
        });
        const { name, folder } = packGames[game];
        signal.throwIfAborted();
        const receipt = await pick({
          title: 'Choose the private shop pack receipt',
          properties: ['openFile', 'noResolveAliases'],
          filters: [{ name: 'Shop receipt', extensions: ['json'] }],
        });
        if (!receipt || signal.aborted) return null;
        const file = await pick({
          title: 'Choose the ZIP from that download',
          properties: ['openFile', 'noResolveAliases'],
          filters: [{ name: 'Game pack', extensions: ['zip'] }],
        });
        if (!file || signal.aborted) return null;
        const root = await pick({
          title: `Choose the ${name} data folder containing ${folder}`,
          properties: ['openDirectory', 'noResolveAliases'],
        });
        if (!root || signal.aborted) return null;
        const input: ShopGamePack = { receipt, file, root, game, gameVersion };
        const { receipt: offer, preview } = await reviewShopGamePack(input).catch(() => {
          throw new ManualModError(
            `Check the completed receipt, ZIP checksum, ${name} version and existing ${folder} folder. A matching pack may already be installed.`,
          );
        });
        signal.throwIfAborted();
        const { source, license } = offer;
        const { title, version, sha256, size, payload } = preview;
        const ticket = randomUUID();
        const detail = [
          `Installation · ${settings.name}\n${settings.executable}`,
          `Private receipt\n${receipt}\n${source.kind === 'order' ? 'Order ' + source.orderId : 'Subscription ' + source.subscriptionId}`,
          `Source ZIP\n${file}`,
          `New file\n${join(preview.directory, preview.name)}`,
          `Confirm this is the data folder for ${name} ${gameVersion}. The game may load the pack automatically next time it starts.`,
          `Install only if your rights under ${license.name} are current. Library cannot verify access from a local receipt.`,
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
        if (!pending || extra.length || pending.ticket !== ticket || typeof confirm !== 'boolean')
          throw new ManualModError(stale);
        const { id, input, settingsRevision, revision, detail } = pending;
        pending = undefined;
        if (!confirm || !(await approve('Install this game pack?', detail, 'Install pack')) || signal.aborted)
          return false;
        await core.installLocalGamePack(id, settingsRevision, input, revision, signal).catch(() => {
          throw new ManualModError(stale);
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
