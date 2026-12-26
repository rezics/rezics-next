import type { LauncherHost } from '../../apps/launcher/src/main/host.ts';
import type { ThunderstoreRequest } from '../../packages/launcher-core/src/thunderstore.ts';

type Input =
  | ThunderstoreRequest
  | { inspect: string; showConfig?: string }
  | { acquire: string }
  | { check: Parameters<LauncherHost['core']['thunderstore']['check']>[0] };

async function operation({ core: { thunderstore } }: LauncherHost, request: Input) {
  if ('inspect' in request) return thunderstore.inspect(request.inspect, request.showConfig);
  if ('acquire' in request) return thunderstore.acquire(request.acquire);
  if ('check' in request) return thunderstore.check(request.check);
  const revision = process.env.REZICS_THUNDERSTORE_REVISION;
  return revision === undefined
    ? { preview: await thunderstore.review(request) }
    : { applied: await thunderstore.apply(request, revision) };
}

export default async function run(host: LauncherHost) {
  console.log(JSON.stringify(await operation(host, await Bun.stdin.json()), null, 2));
}
