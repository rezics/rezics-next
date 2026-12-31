import { createHash } from 'node:crypto';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { serializeDocument } from '@rezics/document';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readNativeAccessTime } from './access-port.ts';
import { MAX_DOCUMENT_BYTES } from './document-limits.ts';
import type { ReadContext } from './model.ts';
import placement from './protected-work-placement.sql';
import { prepareProtectedWorkReleaseSource, type ProtectedWorkReleaseSource } from './protected-work-release-source.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  readProtectedWorkOpening,
  snapshot,
  type ContentReadDependencies,
} from './reads.ts';

// The buyer can narrow the selected target without acquiring the source consent guard.
export { isProtectedWorkPost } from './protected-work-release-source.ts';

type ProtectedPlacement = Pick<
  ProtectedWorkReleaseSource,
  'catalogueId' | 'publicationRevisionId' | 'occurrenceId' | 'bodyLanguage'
>;

/** Internal owner port. The buyer owner prepares and rechecks this precise Content selection. */
export type PrepareProtectedWorkBuyer = (
  actor: AccountActor,
  selection: ProtectedWorkReleaseSource,
  context: Readonly<{ time: AuthoritativeTime; deadline: number }>,
) => Promise<Readonly<{ recheck(): Promise<boolean> }> | null>;

/** Read one privately published opening. This composition is separate from the mounted Book and Post readers. */
export function createProtectedWorkReader(deps: ContentReadDependencies, prepareBuyer: PrepareProtectedWorkBuyer) {
  return async (input: ProtectedPlacement, context: ReadContext) => {
    const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage } = input;
    const route = routeOf(catalogueId);
    if (
      context.actor.kind !== 'account' ||
      route === null ||
      routeOf(publicationRevisionId) !== route ||
      routeOf(occurrenceId) !== route ||
      typeof bodyLanguage !== 'string' ||
      canonicalLanguageKey(bodyLanguage) !== bodyLanguage
    )
      return null;
    const actor = context.actor;
    const { deadline } = context;
    async function observe() {
      const result = await snapshot(deps, catalogueId, context, (client) =>
        placement.run(client, {
          route: route!,
          catalogue_id: catalogueId,
          publication_revision_id: publicationRevisionId,
          occurrence_id: occurrenceId,
          body_language: bodyLanguage,
        }),
      );
      const {
        value,
        anchor: { partition, epoch },
      } = result;
      if (!value || partition.writeState !== 'active' || partition.movedTo !== null) return null;
      return { value, version: JSON.stringify([partition.node, epoch, value]) };
    }
    async function catalogueReadable(threadId: string) {
      const catalogue = (await readPostMetadata(deps, threadId, catalogueId, context)).value;
      return (
        catalogue?.documentKind === 'opening' && !catalogue.interactivePilot && catalogue.visibility === 'published'
      );
    }
    const time = await readNativeAccessTime({ pool: deps.pool, deadline });
    try {
      const selected = await observe();
      if (!selected || !(await catalogueReadable(selected.value.catalogueThreadId))) return null;
      const { workId, programmeId, threadId, postId, revisionId, sha256 } = selected.value;
      if (typeof sha256 !== 'string') return null;
      const target = Object.freeze({ threadId, postId, revisionId, sha256 });
      const selection = Object.freeze({
        workId,
        programmeId,
        catalogueId,
        publicationRevisionId,
        occurrenceId,
        bodyLanguage,
        target,
      });
      const buyer = await prepareBuyer(actor, selection, { time, deadline });
      if (!buyer) return null;
      const source = await prepareProtectedWorkReleaseSource(deps, selection, deadline);
      if (!source) return null;
      const opening = await readProtectedWorkOpening(deps, source, { actor, deadline });
      if (!opening?.body) return null;
      const bytes = Buffer.from(serializeDocument(opening.body), 'utf8');
      if (bytes.length > MAX_DOCUMENT_BYTES || createHash('sha256').update(bytes).digest('hex') !== sha256) return null;
      if (
        !(await catalogueReadable(selected.value.catalogueThreadId)) ||
        (await observe())?.version !== selected.version ||
        !(await source.recheck()) ||
        !(await buyer.recheck())
      )
        return null;
      requireAccessDeadline(deadline);
      return { revisionId, sha256, bodyLanguage, canonicalBytes: bytes.toString('base64') };
    } catch (error) {
      if (error instanceof ContentNotFoundError) return null;
      throw error;
    } finally {
      releaseOperationalTime(time);
    }
  };
}
