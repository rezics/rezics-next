/** Constructed Zone resource command and read application over the Zone-owned Access port. */

import type { ZonePresentationMediaPort } from './adapters/presentation-media.ts';
import { createZoneCommands, zoneIfMatch, type ZoneCommandDependencies } from './resource-commands.ts';
import { createZoneReads, requireZoneAccount, type ZoneReadDependencies } from './resource-reads.ts';
import {
  bindZoneResourceAccess,
  tryZoneResourceAccess,
  zoneResourceAccess,
  type ZoneAccountActor,
  type ZoneActor,
  type ZoneResourceAccessPort,
  type ZoneResourceRuntimeDependencies,
} from './resource-access-port.ts';

export type ZoneResourceRuntime = Readonly<{
  commands: ReturnType<typeof createZoneCommands>;
  reads: ReturnType<typeof createZoneReads>;
}>;

/** Installed native create, configure, publish, owner reads, mutation and platform lifecycle. */
export type ZoneResourceApplication = {
  readonly access: ZoneResourceAccessPort;
  runtime(dependencies: ZoneResourceRuntimeDependencies): ZoneResourceRuntime;
  requireAccount(actor: ZoneActor): asserts actor is ZoneAccountActor;
  readonly ifMatch: typeof zoneIfMatch;
};

let bound: ZoneResourceApplication | undefined;

/** Use cases over the Zone-owned Access port. Native Access is never imported here. */
export function createZoneResourceApplication(
  port: ZoneResourceAccessPort,
  media: ZonePresentationMediaPort,
): ZoneResourceApplication {
  return Object.freeze({
    access: port,
    runtime(dependencies: ZoneResourceRuntimeDependencies): ZoneResourceRuntime {
      const boundDependencies = { ...dependencies, ports: port } satisfies ZoneCommandDependencies &
        ZoneReadDependencies;
      return Object.freeze({
        commands: createZoneCommands(boundDependencies, media),
        reads: createZoneReads(boundDependencies, media),
      });
    },
    requireAccount: requireZoneAccount,
    ifMatch: zoneIfMatch,
  });
}

export function bindZoneResourceApplication(application: ZoneResourceApplication): ZoneResourceApplication {
  bound = application;
  return application;
}

export function zoneResourceApplication(): ZoneResourceApplication {
  if (!bound) throw new TypeError('Zone resource application is not composed');
  return bound;
}

export function tryZoneResourceApplication(): ZoneResourceApplication | undefined {
  return bound;
}

/** Tests restore the process binding; createKernel rebinds native ports. */
export function unbindZoneResourceApplication(): void {
  bound = undefined;
}

export function requireZoneResourceRuntime(dependencies: ZoneResourceRuntimeDependencies): ZoneResourceRuntime {
  return zoneResourceApplication().runtime(dependencies);
}

/** Both directions use the same current Zone visibility and document disclosure as a native page read. */
export function resolveZonePage(
  dependencies: ZoneResourceRuntimeDependencies,
  actor: ZoneActor,
  zoneId: string,
  path: string,
  deadline: number,
) {
  return requireZoneResourceRuntime(dependencies).reads.resolvePage(actor, zoneId, { path }, deadline);
}

export function zonePageById(
  dependencies: ZoneResourceRuntimeDependencies,
  actor: ZoneActor,
  zoneId: string,
  pageId: string,
  deadline: number,
) {
  return requireZoneResourceRuntime(dependencies).reads.resolvePage(actor, zoneId, { id: pageId }, deadline);
}

export { pickZoneName } from '@rezics/composition';
export { bindZoneResourceAccess, zoneResourceAccess, tryZoneResourceAccess };
