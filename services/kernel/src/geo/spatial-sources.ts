import { releaseOperationalTime } from '../command/command.ts';
import { accessCheck, readNativeAccessTime } from '../content/access-port.ts';
import type { ReadContext } from '../content/model.ts';
import { realmOfItem } from '../content/realm-of-item.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from '../content/reads.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck } from '../request/access.ts';
import { routeOf } from '../route/route.ts';

import type { SpatialSource } from './spatial-contract.ts';
export type { SpatialSource } from './spatial-contract.ts';

export type SpatialSourceOptions = Readonly<{
  write?: boolean | 'retained';
  requirePublic?: boolean;
  realmId?: string;
}>;

export type ReadableSpatialSource = Readonly<{
  href: string;
  discussionHref: string;
  label: string | null;
}>;

export type SpatialSourceReader = (
  source: SpatialSource,
  context: ReadContext,
  options?: SpatialSourceOptions,
) => Promise<ReadableSpatialSource | null>;

function matches(
  value: NativePostMetadata | null,
  source: SpatialSource,
  requirePublic: boolean,
): value is NativePostMetadata {
  return (
    value !== null &&
    value.id === source.postId &&
    value.threadId === source.threadId &&
    value.revisionId === source.revisionId &&
    (value.visibility === 'published' || (!requirePublic && value.visibility === 'protected')) &&
    (source.kind === 'post' || (value.kind === 'discussion' && value.documentKind === 'opening'))
  );
}

/** Select the native Post through ordinary Content disclosure, with no body or copied discussion. */
export function createSpatialSourceReader(dependencies: ContentReadDependencies): SpatialSourceReader {
  return async (source, context, options = {}) => {
    const route = routeOf(source.threadId);
    if (
      (source.kind !== 'post' && source.kind !== 'discussion') ||
      route === null ||
      routeOf(source.postId) !== route ||
      routeOf(source.revisionId) !== route ||
      (options.realmId !== undefined && routeOf(options.realmId) === null) ||
      (options.write && context.actor.kind !== 'account')
    )
      return null;

    try {
      let current: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
      const requirePublic = options.requirePublic === true;
      // New bindings select the adopted head. Later reads retain the bound revision.
      const revisionId = options.write === true ? undefined : source.revisionId;
      const initial = await readPostMetadata(
        dependencies,
        source.threadId,
        source.postId,
        context,
        revisionId,
        (retained) => {
          current = retained;
        },
      );
      if (!current || !matches(initial.value, source, requirePublic)) return null;

      if (requirePublic && context.actor.kind !== 'anonymous') {
        const publicSource = await readPostMetadata(
          dependencies,
          source.threadId,
          source.postId,
          { actor: { kind: 'anonymous' }, deadline: context.deadline },
          source.revisionId,
        );
        if (!matches(publicSource.value, source, true)) return null;
      }

      const accessContext = { pool: dependencies.pool, deadline: context.deadline };
      const time = options.write ? await readNativeAccessTime(accessContext, dependencies.clock) : undefined;
      try {
        let mayRevise: AccessCheck | undefined;
        if (time)
          mayRevise = await accessCheck(
            dependencies.access,
            context.actor,
            'post:revise',
            { route, id: source.postId },
            { ...accessContext, time },
          );
        let qualified = false;
        const final = await current(async (client) => {
          if (
            options.realmId !== undefined &&
            (await realmOfItem(client, 'thread', route, source.threadId)) !== options.realmId
          )
            return;
          if (mayRevise && !(await mayRevise(client, time))) return;
          qualified = true;
        });
        if (!qualified || !matches(final.value, source, requirePublic)) return null;
        return {
          href: `/posts/${source.postId}/revisions/${source.revisionId}`,
          discussionHref: `/threads/${source.threadId}?post=${source.postId}#post-${source.postId}`,
          label: final.value.title,
        };
      } finally {
        if (time) releaseOperationalTime(time);
      }
    } catch (error) {
      if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
        return null;
      throw error;
    }
  };
}
