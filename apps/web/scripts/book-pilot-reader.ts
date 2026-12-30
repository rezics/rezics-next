/** Private P01 observations. The writer keeps sole control of the two destructive commands. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { nativeBookSelection } from '@rezics/reader/languages';
import { sameBookAddress, sameBookBody, type BookChapterAddress, type BookChapterPage } from '@rezics/reader/source';
import { decodeJwt } from 'jose';
import {
  readHostedCheckpoint,
  sameCheckpointAddress,
  writeHostedCheckpoint,
} from '../src/books/reader/checkpoint-api.ts';
import { createHostedCatalogueApi } from '../src/books/reader/native-api.ts';
import { verifiedHostedBookBytes } from '../src/books/reader/native-mapper.ts';
import { passageBookmarkChapterOf } from '../src/books/reader/passage-bookmarks.ts';
import { visiblePassages } from '../src/books/reader/visible-passages.ts';
import { bookCoverage } from './book-coverage.ts';
import { walkStackOrigins } from './walk-origins.ts';

const deadline = () => AbortSignal.timeout(30_000);

async function readExactChapter(
  client: KernelClient,
  { publication, selection }: BookChapterAddress,
  { authorization = null, revoked = false }: { authorization?: string | null; revoked?: boolean } = {},
) {
  const api = createHostedCatalogueApi(client, authorization, deadline());
  assert(publication.releaseRevisionId && api.body);
  const result = await api.body(publication.id, selection.occurrenceId, {
    kind: 'publication',
    revisionId: publication.releaseRevisionId,
    ...nativeBookSelection(selection),
  });
  assert(result.state === 'ready');
  const exact = result.value;
  assert(exact.kind === 'publication' && exact.revisionId === publication.releaseRevisionId);
  assert(exact.sourceRevisionId === publication.structureRevisionId && exact.occurrence.kind === 'chapter');
  if (revoked) {
    assert(
      exact.occurrence.availability === 'unavailable' && exact.document === null && exact.selectedLanguage === null,
    );
  } else {
    assert(await verifiedHostedBookBytes(exact, selection));
  }
}

export async function observePilot(
  samples: unknown,
  subjectId: string,
  writer: string,
  original: DocumentSnapshot,
  frenchOriginal: DocumentSnapshot,
) {
  const stack = walkStackOrigins();
  const { parseEnv, readOrdinaryAuthSession, signup, websiteToken } = await import('./accounts-journey-walk.ts');
  const bindings = await parseEnv(resolve(import.meta.dir, '../.dev.vars'));
  assert(bindings.SITE_ORIGINS === stack.web && bindings.AUTH_ISSUER === stack.issuer);
  assert(bindings.LOCAL_MEDIA_ORIGIN === stack.native && bindings.KERNEL_ORIGIN === stack.kernel);
  assert(bindings.WEBSITE_CLIENT_ID === 'rezics-website' && bindings.WEBSITE_CLIENT_KEY);
  const scopes = new Set(bindings.WEBSITE_SCOPES?.split(' '));
  assert(scopes.has('progress_session:list') && scopes.has('progress_session:update'));
  const website = JSON.parse(bindings.WEBSITE_CLIENT_KEY);
  const bell: BookChapterPage[] = [];
  const french: BookChapterAddress[] = [];
  const before = await bookCoverage(createKernelClient(stack.kernel), samples, (id, page) => {
    if (id === subjectId) bell.push(page);
    if (page.language === 'fr') {
      if (french.length === 1) assert(serializeDocument(page.body.document) === serializeDocument(frenchOriginal));
      french.push(page.address);
    }
  });
  assert(before.complete && before.catalogue.selected === 6 && before.editions.found === 3);
  assert(before.chapters.readable === 5 && bell.length === 1 && french.length === 2);
  const page = bell[0]!;
  const positive = french[1]!;
  const canonical = serializeDocument(original);
  assert(serializeDocument(page.body.document) === canonical && positive.selection.bodyLanguage === 'fr');
  const chapter = passageBookmarkChapterOf(page);
  const [block] = visiblePassages(page.body.document.doc);
  assert(chapter && chapter.bodyLanguage === 'en' && block);
  const address = { ...chapter, documentPosition: { blockId: block.id, offset: 0 } };
  console.info('Discovered all six Subjects and read five chapters, including both controls.');

  async function save() {
    const reader = await signup(stack, 'reader');
    assert(reader.accountId !== writer);
    const sessions = new Set<string>();
    async function signIn() {
      const { bearer, session } = await websiteToken(stack, reader, bindings, website);
      const { sid, sub, client_id } = decodeJwt(bearer);
      assert(sub === reader.accountId && client_id === bindings.WEBSITE_CLIENT_ID);
      const current = await readOrdinaryAuthSession(stack, reader, session);
      assert(typeof sid === 'string' && sid && !sessions.has(sid));
      assert(Array.isArray(current.sessions) && current.sessions.some((row) => row.id === sid && row.current === true));
      sessions.add(sid);
      // A Kernel client carries its viewer's read-after-write session, independently of Web sign-in.
      return { client: createKernelClient(stack.kernel), authorization: 'Bearer ' + bearer };
    }

    const first = await signIn();
    await readExactChapter(first.client, page.address, { authorization: first.authorization });
    const empty = await readHostedCheckpoint(first.client, first.authorization, subjectId, deadline());
    assert(empty.state === 'ready' && empty.value.state === 'none');
    const saved = await writeHostedCheckpoint(
      first.client,
      first.authorization,
      { kind: 'save', subjectId, address, expectedRevision: empty.value.revision },
      crypto.randomUUID(),
      deadline(),
    );
    assert(saved.state === 'ready' && saved.value.state === 'saved' && saved.value.resume.availability === 'available');
    assert(sameCheckpointAddress(saved.value.address, address));
    const revision = saved.value.revision;
    console.info('Saved the visible block and confirmed the private checkpoint.');

    // Each fresh session starts with just the Subject. Never supply a remembered URL or position to resume.
    async function resume({ client, authorization }: Awaited<ReturnType<typeof signIn>>, revoked = false) {
      const metadata = await readHostedCheckpoint(client, authorization, subjectId, deadline());
      assert(metadata.state === 'ready' && metadata.value.state === 'saved');
      assert(metadata.value.revision === revision && sameCheckpointAddress(metadata.value.address, address));
      assert(metadata.value.resume.availability === (revoked ? 'unavailable' : 'available'));
      const result = await client.libraryHostedReading.get({
        query: { subjectId },
        headers: { authorization },
        fetch: { signal: deadline(), cache: 'no-store', redirect: 'manual' },
      });
      assert(result.status === 200 && !result.error && result.data?.state === 'saved');
      const value = result.data;
      assert(
        value.subjectId === subjectId && value.revision === revision && sameCheckpointAddress(value.address, address),
      );
      if (revoked) {
        assert(
          isDeepStrictEqual(value, {
            state: 'saved',
            subjectId,
            revision,
            address,
            resume: { availability: 'unavailable', occurrenceId: address.occurrenceId, kind: 'chapter' },
          }),
        );
      } else {
        const view = value.resume;
        assert(view.availability === 'available' && view.occurrenceId === address.occurrenceId);
        assert(view.bodyLanguage === address.bodyLanguage && sameBookBody(view.target, page.address.selection.body));
        assert(view.document.sha256 === address.targetSha256 && view.document.encoding === 'base64');
        assert(view.document.canonicalBytes === Buffer.from(canonical).toString('base64'));
      }
    }
    const second = await signIn();
    await resume(second);
    console.info('Resumed the exact saved chapter in a new session.');
    return {
      async withdrawn(replacement: string) {
        const guest = createKernelClient(stack.kernel);
        let unchanged = false;
        const after = await bookCoverage(guest, samples, (_, opened) => {
          if (sameBookAddress(positive, opened.address)) unchanged = true;
        });
        const gap = after.rows.find((row) => row.id === subjectId)?.chapters[0];
        assert(unchanged && after.catalogue.complete && after.editions.found === 3 && after.chapters.checked === 4);
        assert(after.chapters.readable === 4 && gap?.stage === 'association' && gap.state === 'unlinked');
        await readExactChapter(guest, page.address);
        await resume(second);
        const current = await createHostedCatalogueApi(guest, null, deadline()).children(address.catalogueId, {
          kind: 'publication',
          limit: '1',
        });
        assert(
          current.state === 'ready' && current.value.kind === 'publication' && current.value.revisionId === replacement,
        );
        assert(
          current.value.catalogueId === address.catalogueId &&
            current.value.sourceRevisionId === page.address.publication.structureRevisionId,
        );
        assert(current.value.items.length === 0 && current.value.nextCursor === null);
        console.info('Only the Bell association disappeared. Its old public and private reads still worked.');
      },
      async revoked() {
        const guest = createKernelClient(stack.kernel);
        await readExactChapter(guest, page.address, { revoked: true });
        await resume(await signIn(), true);
        await readExactChapter(guest, positive);
        console.info(
          'The public body was withheld. A fresh session retained the position without a body. The French chapter remained readable.',
        );
      },
    };
  }
  return { bell: page.address, positive, save };
}
