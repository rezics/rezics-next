import type { LauncherHost } from '../../apps/launcher/src/main/host.ts';
import type { ThunderstoreRequest } from '../../packages/launcher-core/src/thunderstore.ts';

export default async function run({ core }: LauncherHost) {
  const request: ThunderstoreRequest | { inspect: string; showConfig?: string } = await Bun.stdin.json();
  if ('inspect' in request) {
    console.log(JSON.stringify(await core.thunderstore.inspect(request.inspect, request.showConfig), null, 2));
    return;
  }
  const revision = process.env.REZICS_THUNDERSTORE_REVISION;
  const result =
    revision === undefined
      ? { preview: await core.thunderstore.review(request) }
      : { applied: await core.thunderstore.apply(request, revision) };
  console.log(JSON.stringify(result, null, 2));
}
