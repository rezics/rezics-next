import { PAGE_GLOBAL_CONTEXT, pickLanguage, subjectOriginalLanguage } from '@rezics/composition';
import { subjectAboutTranslations, supportsSubjectAbout } from '@rezics/definitions/about-post';
import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language-limits';
import { blockParagraphsWithoutSpoilers, checkDocument, type DocumentSnapshot } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectRead } from '../index.ts';
import { CONTENT_DOCUMENT_BYTES } from '../kernel/content/contract/bounds.ts';
import { AgentError, closed, id, language, result } from './runtime.ts';
import { inspectionFields, observeSubject, staleSubject } from './subject-inspection.ts';

const digest = t.String({ pattern: '^sha256:[0-9a-f]{64}$' });
const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
const index = t.Integer({ minimum: 0, maximum: CONTENT_DOCUMENT_BYTES });
const position = t.Object({ block: index, offset: index, candidate: id, release: digest, sha256 }, closed);
export const aboutInput = t.Object(
  {
    subjectId: id,
    context: t.Optional(id),
    revision: inspectionFields.revision,
    locale: t.Optional(language),
    language: t.Optional(t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH })),
    postId: t.Optional(id),
    revisionId: t.Optional(id),
    position: t.Optional(position),
  },
  closed,
);

type About = Static<typeof aboutInput>;

function selection({ subject, account, selectedSynopsis }: SubjectRead, input: About) {
  const translations = !account && !selectedSynopsis ? subjectAboutTranslations(subject) : undefined;
  const languages = [...(translations?.keys() ?? [])];
  const selected =
    input.language ?? pickLanguage(languages, input.locale ?? 'en', subjectOriginalLanguage(subject.statements));
  return { languages, target: selected ? translations?.get(selected) : undefined };
}

/** A single code block can exceed a page. Seek by block and visible UTF-16 offset without splitting a pair. */
function textWindow(body: DocumentSnapshot, start?: Static<typeof position>) {
  if (new TextEncoder().encode(JSON.stringify(body)).length > CONTENT_DOCUMENT_BYTES || !checkDocument(body))
    throw new AgentError('Invalid About document.');
  const nodes = body.doc.content!;
  const blocks = [];
  let { block, offset } = start ?? { block: 0, offset: 0 };
  if (block >= nodes.length) throw staleSubject();
  const stop = Math.min(nodes.length, block + 64);
  let remaining = 8192;
  while (block < stop && remaining > 0) {
    const node = nodes[block]!;
    const text = blockParagraphsWithoutSpoilers(node).join('\n');
    if (offset && (offset >= text.length || text.codePointAt(offset - 1)! > 0xffff)) throw staleSubject();
    let end = Math.min(text.length, offset + remaining);
    if (end < text.length && text.codePointAt(end - 1)! > 0xffff) end--;
    if (end > offset) {
      const code = node.type === 'codeBlock' && node.attrs?.language;
      blocks.push({
        id: node.attrs?.id,
        type: node.type,
        ...(typeof code === 'string' && code.length <= 64 && { language: code }),
        offset,
        text: text.slice(offset, end),
      });
      remaining -= end - offset;
    }
    if (end < text.length) {
      offset = end;
      break;
    }
    block++;
    offset = 0;
  }
  return { blocks, next: block < nodes.length ? { block, offset } : null };
}

/** Read the exact selected Post each time. Its history may remain readable after the Subject stops placing it. */
export async function readSubjectAbout(client: KernelClient, input: About) {
  const { subjectId, context = PAGE_GLOBAL_CONTEXT, locale = 'en', position } = input;
  if (!!input.postId !== !!input.revisionId) throw new AgentError('Supply postId and revisionId together.');
  if (position && (!input.postId || !input.language || !input.revision || !input.context)) throw staleSubject();
  const { first, recheck } = await observeSubject(client, { ...input, context, language: locale });
  const { revision, release, type } = first.subject;
  const scope = { subjectId, context, revision, release };
  const unavailable = { ...scope, state: 'unavailable', next: null };
  const { target, languages } = selection(first, input);
  if (!languages.length) return unavailable;
  if (!Value.Check(digest, release)) throw new AgentError('Missing Subject release.');
  const catalogue = result(await client.definitions.releases({ digest: release }).get());
  if (catalogue.digest !== release) throw staleSubject();
  if (!supportsSubjectAbout(type, catalogue.release)) return unavailable;
  if (!target) return { ...unavailable, languages };
  const { postId, revisionId, language, candidate } = target;
  if (
    !Value.Check(id, candidate) ||
    (input.postId && (input.postId !== postId || input.revisionId !== revisionId)) ||
    (position && (position.candidate !== candidate || position.release !== release))
  )
    throw staleSubject();
  const response = await client.posts({ id: postId }).revisions({ revisionId }).get();
  if (response.status === 404) return unavailable;
  const { post } = result(response);
  if (
    response.status !== 200 ||
    post.id !== postId ||
    post.availability !== 'available' ||
    post.revisionId !== revisionId ||
    post.visibility !== 'published' ||
    !post.subjectIds.includes(subjectId) ||
    !Value.Check(id, post.threadId) ||
    !Value.Check(sha256, post.sha256)
  )
    return unavailable;
  if (position && position.sha256 !== post.sha256) throw staleSubject();
  const containing = await client.threads({ id: post.threadId }).get();
  if (containing.status === 404) return unavailable;
  const { thread } = result(containing);
  if (containing.status !== 200 || thread.id !== post.threadId || thread.availability !== 'available')
    return unavailable;
  const current = selection(await recheck(), input);
  if (
    current.target?.language !== language ||
    current.target.candidate !== candidate ||
    current.target.postId !== postId ||
    current.target.revisionId !== revisionId
  )
    throw staleSubject();
  const page = textWindow(post.body, position);
  const pin = { subjectId, context, revision, language, postId, revisionId };
  return {
    ...pin,
    state: 'available',
    release,
    candidate,
    languages: current.languages,
    threadId: post.threadId,
    licence: post.licence,
    sha256: post.sha256,
    source: `/posts/${postId}/revisions/${revisionId}`,
    blocks: page.blocks,
    next: page.next ? { ...pin, locale, position: { ...page.next, release, candidate, sha256: post.sha256 } } : null,
  };
}
