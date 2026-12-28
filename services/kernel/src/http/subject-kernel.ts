import { createHash } from 'node:crypto';
import type { MessagePort } from 'node:worker_threads';
import type { ViewerActionBindings, ViewerActionResources } from '../access/viewer-actions.ts';
import { contentDeclaration } from '../content/register.ts';
import type { ActionCatalogue } from '../request/access.ts';
import type { Kernel, KernelDependencies } from './kernel.ts';
import { realmAwareContentAccess } from '../resource/content-access.ts';
import { prepareKernel } from './kernel-context.ts';
import { actionCatalogue, MountedRouteCatalogue, type MountedRoute } from './request.ts';
import { subjectExecutors } from './subject-dispatch.ts';
import { declareKernelWriteRates } from './write-rate-routes.ts';

type Role = keyof ReturnType<typeof subjectExecutors>;
type Viewers = { resources: ViewerActionResources; bindings: ViewerActionBindings };
type Declarations = {
  actions: ActionCatalogue;
  bindings: ViewerActionBindings;
  scopes: string;
  handlers: Record<Role, string>;
};

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// Transfer only declarations. Access, credentials, resource readers and request evidence stay local.
function scopes(actions: ActionCatalogue, { resources, bindings }: Viewers) {
  const readers = [...resources].map(([type, r]) => [type, r.readAction, !!r.prepare, !!r.actionAvailability]);
  return digest([[...actions], [...bindings], readers]);
}

function handlers(role: Role, app: { routes: readonly MountedRoute[] }, routes: readonly MountedRoute[]) {
  const selected = subjectExecutors()[role].map((path) => {
    const matches = routes.filter((route) => route.method.toUpperCase() === 'POST' && route.path === path);
    if (matches.length !== 1) throw new Error(`Expected one native Subject handler for POST ${path}`);
    return matches[0]!;
  });
  // Include composed rates and symbol-based admission flags alongside the owner's wire schemas.
  const mounted = new MountedRouteCatalogue(selected, app);
  return digest(
    mounted.routes.map((route, i) => {
      const { headers, query, params, body, response } = selected[i]!.hooks as Record<string, unknown>;
      return [route, headers, query, params, body, response];
    }),
  );
}

function receive(port: MessagePort): Promise<Declarations> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Subject declarations unavailable'));
    port.once('messageerror', fail);
    port.once('close', fail);
    port.once('message', (declarations: Declarations) => {
      resolve(declarations);
      port.close();
    });
  });
}

/** Both entries serve the complete Kernel. The private workers compile just the owning native route group. */
export async function createSubjectListener(
  dependencies: KernelDependencies,
  role: 'entry' | Role,
  ports: MessagePort[],
): Promise<Pick<Kernel, 'fetch' | 'routes'>> {
  if (role === 'entry') {
    const { createKernel } = await import('./kernel.ts');
    if (!ports.length) return createKernel(dependencies);
    let viewers: Viewers | undefined;
    const kernel = createKernel({
      ...dependencies,
      onAccessReady(access, mounted) {
        viewers = mounted;
        dependencies.onAccessReady?.(access, mounted);
      },
    });
    if (!viewers) throw new Error('Subject viewer catalogue unavailable');
    const actions = actionCatalogue(kernel);
    const routes = kernel.routes;
    const declarations: Declarations = {
      actions,
      bindings: viewers.bindings,
      scopes: scopes(actions, viewers),
      handlers: { create: handlers('create', kernel, routes), search: handlers('search', kernel, routes) },
    };
    for (const port of ports) port.postMessage(declarations);
    return kernel;
  }

  const [port] = ports;
  if (!port || ports.length !== 1) throw new Error('Expected one Subject declaration source');
  const host = prepareKernel(dependencies);
  const app = role === 'create' ? host.subjects() : host.search();
  const resources = host.viewerResources(contentDeclaration().permissions);
  const routes = app.routes;
  declareKernelWriteRates(app, routes);
  const declarations = await receive(port);
  const actions = actionCatalogue({ routes }, declarations.actions);
  const { bindings } = declarations;
  if (
    scopes(actions, { resources, bindings }) !== declarations.scopes ||
    handlers(role, app, routes) !== declarations.handlers[role]
  )
    throw new Error('Subject listener disagrees with the complete Kernel');
  host.bindReading(() =>
    realmAwareContentAccess(host.resolveAccess({ actions, realmRoleReader: host.realmRoleReader })),
  );
  host.seal(app, actions, resources, bindings);
  app.compile();
  return app;
}
