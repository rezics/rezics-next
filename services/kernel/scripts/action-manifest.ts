/**
 * Ship the default Kernel catalogue with explicit deltas for optional Account deployments.
 * No application, SQL or validator boot.
 */
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ACCOUNT_INFERENCE_MOUNTS } from '../src/access/action-declarations.ts';
import type { ActionMetadata } from '../src/request/access.ts';
import { NATIVE_CONTAINER_ACTIONS } from '../src/community/actions.ts';
import { NATIVE_CONTENT_ACTIONS } from '../src/content/actions.ts';
import { mountedOperations } from '../src/http/operation-adapter.ts';
import { declaredActions, type MountedRoute } from '../src/http/request.ts';

export const ACTION_CONTRACT = resolve(import.meta.dir, '../../../contracts/actions.json');

export function actionManifest(document: string): string {
  const { paths } = JSON.parse(document) as { paths: Record<string, Record<string, { 'x-requires-mount'?: string }>> };
  const routes: MountedRoute[] = [];
  const optional = new Map<string, MountedRoute[]>();
  for (const mount of Object.values(ACCOUNT_INFERENCE_MOUNTS).flat()) optional.set(mount, []);
  for (const [path, operations] of Object.entries(paths)) {
    for (const [method, detail] of Object.entries(operations)) {
      const mount = detail['x-requires-mount'];
      const group = mount ? optional.get(mount) : routes;
      group?.push({ path, method, hooks: { detail } });
    }
  }
  // Preserve the Kernel's operation order. Access includes the ordered declarations in retained formula digests.
  const native = new Map([...NATIVE_CONTAINER_ACTIONS, ...NATIVE_CONTENT_ACTIONS]);
  const declared = declaredActions(mountedOperations(routes), native);
  const rows: [string, ActionMetadata, string?][] = [...declared];
  for (const [mount, group] of optional) {
    if (!group.length) throw new Error(`Missing Account mount ${mount}`);
    // A shared action such as wallet:read must retain its default authority.
    for (const [name, metadata] of declaredActions(mountedOperations(group), declared)) {
      if (!declared.has(name)) rows.push([name, metadata, mount]);
      else if (!isDeepStrictEqual(declared.get(name), metadata))
        throw new Error(`${mount} changes Account action ${name}`);
    }
  }
  return '[\n  ' + rows.map((row) => JSON.stringify(row)).join(',\n  ') + '\n]\n';
}

if (import.meta.main) {
  const contract = await Bun.file(new URL('../../../contracts/openapi.json', import.meta.url)).text();
  await Bun.write(ACTION_CONTRACT, actionManifest(contract));
}
