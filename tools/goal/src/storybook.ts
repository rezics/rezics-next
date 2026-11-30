import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import type { Brief } from './types.ts';

export type StorybookProject = 'packages/ui' | 'apps/web';
const LOCAL_STORYBOOK_AVAILABLE = false;

export type StorybookServer = { project: StorybookProject; name: string; port: number; url: string; start: string };

function touches(paths: readonly string[], project: StorybookProject): boolean {
  const root = project.split('/');
  return paths.some((path) => {
    const segments = path.replace(/^\.\//, '').split('/');
    for (const [index, expected] of root.entries()) {
      const segment = segments[index];
      if (segment === '**') return true;
      if (segment === undefined || (segment !== expected && segment !== '*')) return false;
    }
    return true;
  });
}

/** The loopback port is derived from the worktree path, so resumes reconnect and concurrent trees do not share one. */
function port(worktree: string, project: StorybookProject): number {
  const digest = createHash('sha256')
    .update(`${resolve(worktree)}\0${project}`)
    .digest();
  return 10_000 + (digest.readUInt32BE(0) % 50_000);
}

/** The Storybook catalogues an interface task works against, each served from its own worktree. */
export function storybookServers(
  worktree: string | undefined,
  brief: Pick<Brief, 'kind' | 'paths'> | undefined,
): StorybookServer[] {
  if (!worktree || !brief) return [];
  // Both catalogues start through apps/web/scripts/storybook-dev.ts, which still refuses interactive use; offering
  // the servers only makes workers fail. Re-enable once that script serves a local worktree Storybook.
  if (!LOCAL_STORYBOOK_AVAILABLE) return [];
  const paths = brief.paths ?? [];
  const web = touches(paths, 'apps/web');
  const ui = touches(paths, 'packages/ui');
  // Web composes the UI catalogue through a ref, so a Web task also gets its own UI server.
  const projects: StorybookProject[] =
    web || (!ui && brief.kind === 'interface') ? ['packages/ui', 'apps/web'] : ui ? ['packages/ui'] : [];
  const root = resolve(worktree);
  const uiPort = port(root, 'packages/ui');
  const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;
  return projects.map((project) => {
    const catalogue = project === 'apps/web' ? 'web' : 'ui';
    const own = port(root, project);
    const ref = project === 'apps/web' ? `STORYBOOK_UI_URL=http://127.0.0.1:${uiPort} ` : '';
    return {
      project,
      name: `storybook_${catalogue}`,
      port: own,
      url: `http://127.0.0.1:${own}/mcp`,
      start: `CACHE_DIR=${quote(join(root, '.temp', 'storybook-cache', catalogue))} ${ref}bun run --cwd ${project} storybook --host 127.0.0.1 --port ${own} --exact-port --ci`,
    };
  });
}
