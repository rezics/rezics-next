/** Generate the default deployment's compact action declarations. No application, SQL or validator boot. */
import { resolve } from 'node:path';
import { NATIVE_CONTAINER_ACTIONS } from '../src/community/actions.ts';
import { NATIVE_CONTENT_ACTIONS } from '../src/content/actions.ts';
import { actionCatalogue, type MountedRoute } from '../src/http/request.ts';

export const ACTION_CONTRACT = resolve(import.meta.dir, '../../../contracts/actions.json');

export function actionManifest(document: string): string {
  const { paths } = JSON.parse(document) as { paths: Record<string, Record<string, { operationId: string }>> };
  const routes: MountedRoute[] = [];
  for (const [path, operations] of Object.entries(paths)) {
    for (const [method, detail] of Object.entries(operations)) {
      // These describe-only OpenAPI surfaces require explicit ports missing from the default production mount.
      if (/^(?:asset_shop|asset_workspace)\.|^market\.[a-z_]*auction/.test(detail.operationId)) continue;
      routes.push({ path, method, hooks: { detail } });
    }
  }
  const declared = actionCatalogue({ routes }, new Map([...NATIVE_CONTAINER_ACTIONS, ...NATIVE_CONTENT_ACTIONS]));
  const rows = [...declared].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return '[\n  ' + rows.map((row) => JSON.stringify(row)).join(',\n  ') + '\n]\n';
}

if (import.meta.main) {
  const contract = await Bun.file(new URL('../../../contracts/openapi.json', import.meta.url)).text();
  await Bun.write(ACTION_CONTRACT, actionManifest(contract));
}
