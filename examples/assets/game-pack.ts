import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gamePackCandidate } from '@rezics/launcher-contract';
import type { ShopPage } from '@rezics/client';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  applyGamePack,
  listGamePacks,
  reviewGamePack,
  type GamePackRequest,
} from '../../packages/launcher-core/src/game-packs.ts';

const option = { type: 'string' } as const;
const { values: args } = parseArgs({
  options: {
    game: option,
    root: option,
    version: option,
    file: option,
    size: option,
    receipt: option,
    sha256: option,
    remove: option,
    list: { type: 'boolean' },
    confirm: option,
  },
});

// The receipt supplies inert review facts and pins only. Hosts, local paths and game version
// must always come from the person operating this device.
async function readReceipt(path: string) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size < 1 || info.size > 65536)
      throw new Error('Choose a shop pack receipt up to 64 KiB.');
    const bytes = Buffer.alloc(info.size);
    if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length)
      throw new Error('Incomplete receipt.');
    type Offer = ShopPage['offers'][number];
    const { receipt } = JSON.parse(bytes.toString('utf8')) as {
      receipt: Pick<Offer, 'id' | 'productId' | 'targetId' | 'version' | 'license' | 'title' | 'requires' | 'stamp'> & {
        file: Offer['files'][number];
        source: NonNullable<Offer['delivery']>;
      };
    };
    if (
      !receipt?.file ||
      typeof receipt.file.name !== 'string' ||
      !gamePackCandidate(receipt.file) ||
      typeof receipt.file.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(receipt.file.sha256) ||
      typeof receipt.license?.terms !== 'string' ||
      !receipt.source ||
      !['order', 'claim', 'period'].includes(receipt.source.kind) ||
      ![receipt.id, receipt.productId, receipt.targetId, receipt.version, receipt.title, receipt.stamp].every(
        (value) => typeof value === 'string' && value.length,
      )
    )
      throw new Error('Review a complete shop pack receipt.');
    return receipt;
  } finally {
    await handle.close();
  }
}

async function run() {
  const game = args.game;
  if (!args.root || (game !== 'factorio' && game !== 'mindustry' && game !== 'terraria')) {
    throw new Error('Choose --game factorio, mindustry or terraria and --root GAME_DATA_DIRECTORY.');
  }
  const root = resolve(args.root);
  const installOptions = [args.file, args.version, args.size, args.sha256, args.receipt].some(
    (value) => value !== undefined,
  );
  if (args.list) {
    if (args.remove !== undefined || args.confirm !== undefined || installOptions) {
      throw new Error('Use --list with --game and --root only.');
    }
    return listGamePacks({ game, root });
  }
  if (args.receipt !== undefined) {
    if (
      !args.file ||
      !args.version ||
      args.remove !== undefined ||
      args.size !== undefined ||
      args.sha256 !== undefined
    )
      throw new Error('Use --receipt with --file and --version. The receipt supplies both pins.');
    const receipt = await readReceipt(args.receipt);
    const request: GamePackRequest = {
      action: 'install',
      root,
      game,
      gameVersion: args.version,
      file: resolve(args.file),
      size: receipt.file.size,
      sha256: receipt.file.sha256,
    };
    const preview = await reviewGamePack(request);
    const revision = createHash('sha256')
      .update(JSON.stringify([receipt, preview.revision]))
      .digest('hex');
    if (args.confirm === undefined) return { receipt, preview: { ...preview, revision } };
    if (args.confirm !== revision) throw new Error('Review the receipt, game instance and files again.');
    return { applied: await applyGamePack(request, preview.revision) };
  }
  let request: GamePackRequest;
  if (args.remove !== undefined) {
    if (!args.remove || installOptions) throw new Error('Choose --remove NAME without install options.');
    request = { action: 'remove', game, root, name: args.remove };
  } else {
    if (!args.version || !args.file || !args.size || !args.sha256) {
      throw new Error('Specify --version GAME_VERSION --file ZIP --size BYTES --sha256 DIGEST.');
    }
    request = {
      action: 'install',
      game,
      root,
      gameVersion: args.version,
      file: resolve(args.file),
      size: Number(args.size),
      sha256: args.sha256.toLowerCase(),
    };
  }
  if (args.confirm === undefined) return { preview: await reviewGamePack(request) };
  return { applied: await applyGamePack(request, args.confirm) };
}

try {
  console.log(JSON.stringify(await run(), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unable to read the game pack.');
  process.exitCode = 1;
}
