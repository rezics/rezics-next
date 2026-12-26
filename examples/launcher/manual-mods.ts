import type { LauncherHost } from '../../apps/launcher/src/main/host.ts';
import type { ManualModRequirement } from '../../packages/launcher-core/src/manual-mod-acquisition.ts';

type Input =
  | { action: 'list' }
  | { action: 'begin'; requirements: ManualModRequirement[] }
  | { action: 'status' | 'cancel'; job: string }
  | { action: 'provide' | 'export'; job: string; id: string; file: string };

async function operation({ core: { manualMods } }: LauncherHost, request: Input) {
  switch (request.action) {
    case 'list':
      return manualMods.list();
    case 'begin':
      return manualMods.begin(request.requirements);
    case 'status':
      return manualMods.status(request.job);
    case 'provide':
      return manualMods.provide(request.job, request.id, request.file);
    case 'export': {
      const revision = process.env.REZICS_MOD_EXPORT_REVISION;
      const { job, id, file } = request;
      return revision === undefined
        ? { preview: await manualMods.reviewExport(job, id, file) }
        : { exported: await manualMods.export(job, id, file, revision) };
    }
    case 'cancel':
      await manualMods.cancel(request.job);
      return { cancelled: request.job };
    default:
      throw new Error('Choose list, begin, status, provide, export or cancel.');
  }
}

export default async function run(host: LauncherHost) {
  console.log(JSON.stringify(await operation(host, await Bun.stdin.json()), null, 2));
}
