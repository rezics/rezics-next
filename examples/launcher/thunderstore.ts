import type { LauncherHost } from '../../apps/launcher/src/main/host.ts';
import type { ThunderstoreRequest } from '../../packages/launcher-core/src/thunderstore.ts';

export default async function run({ core }: LauncherHost) {
  const request: ThunderstoreRequest = await Bun.stdin.json();
  const revision = process.env.REZICS_THUNDERSTORE_REVISION;
  const result =
    revision === undefined
      ? { preview: await core.thunderstore.review(request) }
      : { applied: await core.thunderstore.apply(request, revision) };
  console.log(JSON.stringify(result, null, 2));
}
