import { createHash, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { fromPlainText, type DocumentSnapshot, serializeDocument } from '@rezics/document';
import { partitionOf, routeOf } from '../../../../services/kernel/src/route/route.ts';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import type { NativeWebStack } from './stack.ts';
import { createPublishAttachmentWorkPlace } from './publish-attachment-reply-fixture.ts';

export type JourneyPost = Readonly<{
  title: string;
  threadId: string;
  postId: string;
  revisionId: string;
  sha256: string;
  body: DocumentSnapshot;
}>;

export type HostedBookJourneySeed = Readonly<{
  subjectId: string;
  subjectTitle: string;
  placeId: string;
  authorAccountId: string;
  memberAccountId: string;
  author: KernelClient;
  member: KernelClient;
  anonymous: KernelClient;
  opening: JourneyPost;
  chapterOne: JourneyPost;
  chapterTwo: JourneyPost;
  chapterFrench: JourneyPost;
}>;

export type HostedReaderControl = Readonly<{
  subjectId: string;
  subjectTitle: string;
  authorAccountId: string;
  memberAccountId: string;
  author: KernelClient;
  member: KernelClient;
  anonymous: KernelClient;
  catalogueId: string;
  structureRevisionId: string;
  publicationRevisionId: string;
  occurrenceId: string;
  chapterTitle: string;
  opening: JourneyPost;
  chapter: JourneyPost;
  disclosureId: string;
  nextChapter?: Readonly<{ occurrenceId: string; title: string; post: JourneyPost }>;
}>;

type GeneratedResult<T> = Readonly<{ status: number; error: unknown; data: T | null | undefined }>;

function admitted<T>(result: GeneratedResult<T>, expected: number, operation: string): T {
  if (result.status !== expected || result.error || result.data == null) {
    throw new Error(
      `${operation} returned HTTP ${result.status}: ${result.error ? String(result.error) : 'no response data'}`,
    );
  }
  return result.data;
}

/** Keep generated client calls inside this attempt's native stack and retain its request observations. */
export function nativeKernelClient(stack: NativeWebStack, persona: string, authorization?: string): KernelClient {
  const fetcher: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
    return stack.kernel(
      `${url.pathname}${url.search}`,
      {
        method: request.method,
        headers: request.headers,
        ...(body === undefined ? {} : { body }),
        signal: request.signal,
      },
      persona,
    );
  };
  return createKernelClient(stack.kernelOrigin, {
    fetch: fetcher,
    ...(authorization ? { headers: { authorization } } : {}),
  });
}

function digest(body: DocumentSnapshot): string {
  return createHash('sha256')
    .update(Buffer.from(serializeDocument(body), 'utf8'))
    .digest('hex');
}

// Each isolated stack owns one native Global grant. Every Book still requires
// a fresh authenticated Subject command under the actor's current authority.
const workPlaces = new WeakMap<NativeWebStack, ReturnType<typeof createPublishAttachmentWorkPlace>>();

async function createJourneySubject(stack: NativeWebStack, label: string) {
  let current = workPlaces.get(stack);
  if (!current) {
    current = createPublishAttachmentWorkPlace(stack).catch((error) => {
      workPlaces.delete(stack);
      throw error;
    });
    workPlaces.set(stack, current);
  }
  const { placeId } = await current;
  const credential = await stack.authPersona('alice');
  const author = nativeKernelClient(stack, 'alice', credential.authorization);
  const memberCredential = await stack.authPersona('bob');
  const subjectTitle = `${label} · The Lantern Ferry`;
  const created = await author.subjects.post(
    { type: 'schema:Book', labels: { en: subjectTitle } },
    { headers: { 'idempotency-key': JSON.stringify(randomUUID()) } },
  );
  const { subject } = admitted(created, 201, 'Generated Book subject creation');
  if (!subject.id || subject.type !== 'schema:Book' || subject.labels.en !== subjectTitle)
    throw new Error('Generated Book creation returned a different Subject');
  return {
    placeId,
    author,
    authorAccountId: credential.accountId,
    subjectId: subject.id,
    subjectTitle,
    member: nativeKernelClient(stack, 'bob', memberCredential.authorization),
    memberAccountId: memberCredential.accountId,
    anonymous: nativeKernelClient(stack, 'anonymous'),
  };
}

export async function createJourneyPost(
  author: KernelClient,
  placeId: string,
  subjectId: string | null,
  title: string,
  content: string | DocumentSnapshot,
  visibility: 'draft' | 'published' = 'draft',
  licence = 'LicenseRef-rezics-terms',
  idempotencyKey: string = randomUUID(),
): Promise<JourneyPost> {
  const body = typeof content === 'string' ? fromPlainText(content) : content;
  const result = await author.threads.post(
    {
      placeId,
      title,
      body,
      licence,
      // Studio drafts keep editable references, including the opening awaiting its first Book binding.
      subjectIds: subjectId === null ? [] : [subjectId],
      visibility,
    },
    { headers: { 'idempotency-key': JSON.stringify(idempotencyKey) } },
  );
  const { thread } = admitted(result, 201, `Generated ${visibility} manuscript creation`);
  const post = thread.firstPost;
  const matchesSubject = (ids: readonly string[]) =>
    subjectId === null ? ids.length === 0 : ids.length === 1 && ids[0] === subjectId;
  if (
    thread.placeId !== placeId ||
    thread.kind !== 'discussion' ||
    thread.availability !== 'available' ||
    thread.visibility !== visibility ||
    thread.title !== title ||
    !matchesSubject(thread.subjectIds) ||
    post.availability !== 'available' ||
    post.threadId !== thread.id ||
    post.authorId !== thread.authorId ||
    post.visibility !== visibility ||
    !matchesSubject(post.subjectIds)
  )
    throw new Error(`Generated manuscript ${title} returned a different opening or post`);
  if (post.sha256 !== digest(body))
    throw new Error(`Generated manuscript ${title} digest differs from its source bytes`);
  return {
    title,
    threadId: thread.id,
    postId: post.id,
    revisionId: post.revisionId,
    sha256: post.sha256,
    body,
  };
}

export async function createHostedBookJourneySeed(
  stack: NativeWebStack,
  label = 'Private draft journey',
): Promise<HostedBookJourneySeed> {
  const base = await createJourneySubject(stack, label);
  const opening = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${label} · Book opening`,
    'At the last ferry of the evening, Mara found a brass lantern still warm from the crossing.',
  );
  const chapterOne = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${label} · Chapter one draft`,
    'Mara counted the lights along the harbor while the tide carried the ferry home.',
  );
  const chapterTwo = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${label} · Chapter two draft`,
    'At dawn, the ferryman left a map beneath the lantern for the next traveler.',
  );
  const chapterFrench = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${label} · French chapter draft`,
    'Mara regardait les lanternes du port pendant que le dernier bac rentrait à la maison.',
  );
  return {
    ...base,
    opening,
    chapterOne,
    chapterTwo,
    chapterFrench,
  };
}

export async function createUnlinkedHostedBookJourneySeed(stack: NativeWebStack) {
  const label = `Late Book binding ${randomUUID().slice(0, 8)}`;
  const base = await createJourneySubject(stack, label);
  const subjectRoute = routeOf(base.subjectId);
  if (subjectRoute === null) throw new Error('The journey Subject has no native home');

  for (let attempt = 0; attempt < 4; attempt++) {
    const opening = await createJourneyPost(
      base.author,
      base.placeId,
      null,
      `${label} · Opening ${attempt + 1}`,
      'At dusk, Nia untied the boat and waited for the tide to turn.',
    );
    const openingRoute = routeOf(opening.postId);
    if (openingRoute === null) throw new Error('The journey opening has no native home');
    if (partitionOf(openingRoute) === partitionOf(subjectRoute)) continue;

    const chapter = await createJourneyPost(
      base.author,
      base.placeId,
      base.subjectId,
      `${label} · Chapter draft`,
      'Nia followed the channel markers until the painted boathouse came into view.',
    );
    return { ...base, opening, chapter };
  }
  throw new Error('Could not create an unlinked Book opening outside the Subject home');
}

export async function readNativePost(client: KernelClient, postId: string) {
  const result = await client.posts({ id: postId }).get();
  const data = admitted(result, 200, `Generated exact Post read ${postId}`) as {
    post: {
      availability: string;
      id: string;
      threadId: string;
      revisionId: string;
      sha256: string;
      body: DocumentSnapshot;
      subjectIds: readonly string[];
      visibility: string;
    };
  };
  if (data.post.id !== postId || data.post.availability !== 'available')
    throw new Error(`Generated exact Post read ${postId} did not return its available body`);
  return data.post;
}

export async function createPrepublishedReaderControl(
  stack: NativeWebStack,
  chapterBody: string | DocumentSnapshot = 'A separate reader control keeps its own lantern beside the harbor steps.',
  options: {
    publicationTitle?: string;
    chapterTitle?: string;
    chapterLicence?: string;
    nextChapter?: { title: string; body: string | DocumentSnapshot };
  } = {},
): Promise<HostedReaderControl> {
  const publicationTitle = options.publicationTitle ?? 'Prepublished reader control';
  const chapterTitle = options.chapterTitle ?? 'Control chapter · Beside the harbor steps';
  const base = await createJourneySubject(stack, publicationTitle);
  const opening = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${publicationTitle} · Book record`,
    'This one-chapter control exists only to exercise the mounted reader after a separate author journey.',
    'published',
  );
  const chapter = await createJourneyPost(
    base.author,
    base.placeId,
    base.subjectId,
    `${publicationTitle} · Chapter draft`,
    chapterBody,
    'draft',
    options.chapterLicence,
  );
  const creationKey = randomUUID();
  const occurrenceId = await hostedOccurrenceId(opening.postId, creationKey);
  const nextChapter = options.nextChapter
    ? {
        occurrenceId: await hostedOccurrenceId(opening.postId, randomUUID()),
        title: options.nextChapter.title,
        post: await createJourneyPost(
          base.author,
          base.placeId,
          base.subjectId,
          `${publicationTitle} · Next chapter draft`,
          options.nextChapter.body,
          'draft',
          options.chapterLicence,
        ),
      }
    : undefined;
  const chapters = [{ occurrenceId, title: chapterTitle, post: chapter }];
  if (nextChapter) chapters.push(nextChapter);
  const published = await publishJourneyChapters(base.author, opening, chapters, creationKey);
  return {
    subjectId: base.subjectId,
    subjectTitle: base.subjectTitle,
    authorAccountId: base.authorAccountId,
    memberAccountId: base.memberAccountId,
    author: base.author,
    member: base.member,
    anonymous: base.anonymous,
    catalogueId: opening.postId,
    structureRevisionId: published.structureRevisionId,
    publicationRevisionId: published.publicationRevisionId,
    occurrenceId,
    chapterTitle,
    opening,
    chapter,
    disclosureId: published.disclosures[0]!.disclosureId,
    ...(nextChapter ? { nextChapter } : {}),
  };
}

/** The local pilot can replay these writes. A new native journey supplies a fresh creation key. */
export async function publishJourneyChapters(
  author: KernelClient,
  opening: JourneyPost,
  chapters: readonly { occurrenceId: string; title: string; post: JourneyPost }[],
  creationKey: string,
  language?: string,
) {
  const placements = chapters.map(({ occurrenceId, title, post }, position) => ({
    occurrenceId,
    parentId: null,
    position,
    title,
    kind: 'chapter' as const,
    target: { threadId: post.threadId, postId: post.postId, revisionId: post.revisionId, sha256: post.sha256 },
  }));
  const created = await author.hostedCatalogues.post(
    {
      postId: opening.postId,
      threadId: opening.threadId,
      placements,
    },
    { headers: { 'idempotency-key': JSON.stringify(creationKey) } },
  );
  const structure = admitted(created, 201, 'Generated control outline creation') as {
    catalogueId: string;
    revisionId: string;
  };
  if (structure.catalogueId !== opening.postId)
    throw new Error('Generated control outline changed its catalogue identity');
  // Selecting a draft in a public catalogue does not itself disclose the source.
  // Only the exact revision is readable through this Book; the direct Post must remain private.
  const disclosures = [];
  let structureRevisionId = structure.revisionId;
  for (const { occurrenceId, title, target } of placements) {
    const consent = await author
      .posts({ id: target.postId })
      .$issueRevisionDisclosure.post(
        { catalogueId: structure.catalogueId, target },
        { headers: { 'idempotency-key': JSON.stringify(creationKey + '-consent-' + occurrenceId) } },
      );
    const permission = admitted(consent, 200, 'Generated exact Book-scoped chapter consent');
    if (permission.catalogueId !== structure.catalogueId || permission.state !== 'issued')
      throw new Error('Generated control permission did not acknowledge the selected Book');
    disclosures.push({ catalogueId: opening.postId, target, disclosureId: permission.disclosureId });
    if (language) {
      const binding = await author
        .hostedCatalogues({ id: opening.postId })
        .occurrences({ occurrenceId })
        .$bindLanguage.post(
          { expectedRevisionId: structureRevisionId, language, title, target, makeDefault: true },
          { headers: { 'idempotency-key': JSON.stringify(creationKey + '-language-' + occurrenceId) } },
        );
      structureRevisionId = admitted(binding, 200, 'Declare the default chapter language').revisionId;
    }
  }
  const published = await author.hostedCatalogues({ id: opening.postId }).$publish.post(
    {
      expectedRevisionId: structureRevisionId,
      expectedPublicationId: null,
      occurrenceIds: placements.map(({ occurrenceId }) => occurrenceId),
    },
    { headers: { 'idempotency-key': JSON.stringify(creationKey + '-publication') } },
  );
  const release = admitted(published, 200, 'Generated control publication') as {
    catalogueId: string;
    revisionId: string;
  };
  if (release.catalogueId !== opening.postId)
    throw new Error('Generated control publication changed its catalogue identity');
  return { structureRevisionId, publicationRevisionId: release.revisionId, disclosures };
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let value = 0; value < table.length; value += 1) {
    let current = value;
    for (let bit = 0; bit < 8; bit += 1) current = current & 1 ? 0xedb88320 ^ (current >>> 1) : current >>> 1;
    table[value] = current >>> 0;
  }
  return table;
})();

function pngChunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksumData = Buffer.concat([name, data]);
  let checksum = 0xffffffff;
  for (const byte of checksumData) checksum = crcTable[(checksum ^ byte) & 0xff]! ^ (checksum >>> 8);
  const checksumBytes = Buffer.alloc(4);
  checksumBytes.writeUInt32BE((checksum ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, checksumData, checksumBytes]);
}

/** A deterministic, test-owned cover image with no external file or network dependency. */
export function lanternFerryCoverPng(): Buffer {
  const width = 64;
  const height = 80;
  const pixels = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4);
    pixels[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = row + 1 + x * 4;
      const water = y >= 51 && ((x + y) % 11 < 2 || y > 64);
      const lantern = x >= 27 && x <= 36 && y >= 22 && y <= 47;
      const glow = x >= 22 && x <= 41 && y >= 18 && y <= 49 && !lantern;
      if (lantern) pixels.set([39, 48, 51, 255], offset);
      else if (glow) pixels.set([232, 177, 89, 255], offset);
      else if (water) pixels.set([48, 98, 117, 255], offset);
      else pixels.set([238, 224, 194, 255], offset);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
