import type { LauncherHost } from '../../apps/launcher/src/main/host.ts';
import { collectProfileMods, reviewMods } from '../../apps/launcher/src/main/profile-mods.ts';

export default async function run({ core }: LauncherHost) {
  const request = await Bun.stdin.json();
  const game = (await core.listInstances()).find(({ id }) => id === request.instanceId);
  if (!game) throw new Error('Choose an installed game.');
  const signal = new AbortController().signal;
  if (request.action === 'inventory' && typeof request.loader === 'string') {
    const { local, warnings } = await reviewMods(core, game, request.loader, null, signal);
    if (!local) throw new Error(warnings.join(' '));
    console.log(JSON.stringify(local, null, 2));
  } else if (request.action === 'collect') {
    console.log(JSON.stringify(await collectProfileMods(core, game, request.manifest, signal), null, 2));
  } else throw new Error('Choose inventory with a loader or collect with a manifest.');
}
