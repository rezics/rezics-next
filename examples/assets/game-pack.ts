import { applyShopGamePack, reviewShopGamePack } from '../../packages/launcher-core/src/shop-game-pack.ts';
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
    const input = {
      game,
      root,
      gameVersion: args.version,
      file: resolve(args.file),
      receipt: resolve(args.receipt),
    } as const;
    if (args.confirm === undefined) return reviewShopGamePack(input);
    return { applied: await applyShopGamePack(input, args.confirm) };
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
