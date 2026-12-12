import { createHash } from 'node:crypto';
import { serializeDocument } from '@rezics/document';
import type { ReadContext } from './model.ts';
import { MAX_DOCUMENT_BYTES } from './document.ts';
import {
  ContentNotFoundError,
  readPost,
  readPostMetadata,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { prepareManuscriptTarget } from './manuscript-disclosure.ts';
import type { HostedChapterTarget, HostedDependencies, HostedPostTarget } from './hosted-chapters-model.ts';

type TargetIdentity = Pick<NativePostMetadata, 'id' | 'threadId' | 'revisionId' | 'sha256'>;

function matches(value: TargetIdentity | null, target: HostedPostTarget): boolean {
  return (
    value !== null &&
    value.id === target.postId &&
    value.threadId === target.threadId &&
    value.revisionId === target.revisionId &&
    value.sha256 === target.sha256
  );
}

export { hostedTargetKey } from './hosted-target.ts';

export async function prepareHostedPostOpening(
  deps: HostedDependencies,
  catalogueId: string,
  threadId: string,
  context: ReadContext,
) {
  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  const initial = await readPostMetadata(deps, threadId, catalogueId, context, undefined, (current) => {
    observation.current = current;
  });
  if (!initial.value || !observation.current) throw new ContentNotFoundError();
  return { value: initial.value, anchor: initial.anchor, current: observation.current };
}

/** Retain the original native source and prepared ancestry/Access checks across
 * page work. Both observations select metadata only; a fresh head observation
 * cannot replace this handle, even when the requested revision still exists. */
export async function prepareHostedTargetMetadata(
  deps: HostedDependencies,
  target: HostedChapterTarget,
  context: ReadContext,
) {
  if ('documentId' in target) return prepareManuscriptTarget(deps, target, context, false);
  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  try {
    const initial = await readPostMetadata(
      deps,
      target.threadId,
      target.postId,
      context,
      target.revisionId,
      (current) => {
        observation.current = current;
      },
    );
    if (!initial.value || !matches(initial.value, target) || !observation.current) return null;
    const original = { authorId: initial.value.authorId, licence: initial.value.licence };
    const retained = observation.current;
    return {
      async final() {
        try {
          const result = await retained();
          if (
            !result.value ||
            !matches(result.value, target) ||
            result.value.authorId !== original.authorId ||
            result.value.licence !== original.licence
          )
            return null;
          return { ...original, anchor: result.anchor };
        } catch (error) {
          if (error instanceof ContentNotFoundError) return null;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

/**
 * Select the body through ordinary Post disclosure and close its original
 * authority after checking the bytes. The final projection is metadata only.
 */
export async function prepareHostedTarget(deps: HostedDependencies, target: HostedChapterTarget, context: ReadContext) {
  if ('documentId' in target) return prepareManuscriptTarget(deps, target, context, true);
  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  try {
    const opened = await readPost(deps, target.threadId, target.postId, context, target.revisionId, {
      expectedSha256: target.sha256,
      close(current) {
        observation.current = current;
      },
    });
    const post = opened.value;
    if (post?.availability !== 'available' || !matches(post, target) || !observation.current) return null;
    const retained = observation.current;
    const bytes = Buffer.from(serializeDocument(post.body), 'utf8');
    if (bytes.length > MAX_DOCUMENT_BYTES || createHash('sha256').update(bytes).digest('hex') !== target.sha256)
      return null;
    return {
      async final() {
        try {
          const current = await retained();
          if (
            !current.value ||
            !matches(current.value, target) ||
            current.value.authorId !== post.authorId ||
            current.value.licence !== post.licence ||
            current.anchor.epoch !== opened.anchor.epoch
          )
            return null;
          return {
            authorId: post.authorId,
            licence: post.licence,
            anchor: current.anchor,
            canonicalBytes: bytes.toString('base64'),
          };
        } catch (error) {
          if (error instanceof ContentNotFoundError) return null;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

/** Library checkpoints and occurrence metadata share the page disclosure contract. */
export async function discloseHostedTargetMetadata(
  deps: HostedDependencies,
  target: HostedChapterTarget,
  context: ReadContext,
) {
  const guard = await prepareHostedTargetMetadata(deps, target, context);
  return (await guard?.final()) ?? null;
}
