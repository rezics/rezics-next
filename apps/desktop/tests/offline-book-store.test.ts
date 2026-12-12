import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OfflineBookStore, type OfflineBookOwner } from '../src/offline-book-store';

const firstOwner = { origin: 'https://reader.test', account: 'a'.repeat(64) } satisfies OfflineBookOwner;
const secondOwner = { ...firstOwner, account: 'b'.repeat(64) } satisfies OfflineBookOwner;
const anonymousOwner = { ...firstOwner, account: 'anonymous' } satisfies OfflineBookOwner;
const otherOrigin = { ...firstOwner, origin: 'https://other.test' } satisfies OfflineBookOwner;

async function withStore(run: (root: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), 'rezics-desktop-downloads-'));
  try {
    await run(join(directory, 'offline'));
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function directory(root: string, owner: OfflineBookOwner): string {
  return join(root, sha256(JSON.stringify([owner.origin, owner.account])));
}

function filename(root: string, owner: OfflineBookOwner, slot = 0): string {
  return join(directory(root, owner), `chapter-${slot}.json`);
}

function id(value: number): string {
  return `0192f3a0-6c1e-7b2a-9d4e-${value.toString(16).padStart(12, '0')}`;
}

function fixture(index: number, language = 'fr', source: 'post' | 'document' = 'post') {
  const bytes = Buffer.from(
    JSON.stringify({
      doc: {
        content: [
          {
            attrs: { id: `paragraph-${index}` },
            content: [{ text: `The author's original chapter ${index}.`, type: 'text' }],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      },
      profile: 'text',
      version: 'rezics-document-v1',
    }),
  );
  const sha = sha256(bytes);
  const catalogueId = id(1);
  const release = id(index + 2);
  const occurrenceId = id(index + 20);
  const bodyId = id(index + 40);
  const revisionId = id(index + 60);
  const query = new URLSearchParams({
    view: 'chapter',
    release,
    occurrence: occurrenceId,
    [source === 'document' ? 'bodyDocument' : 'bodyPost']: bodyId,
    bodyRevision: revisionId,
    bodySha256: sha,
    bodyLanguage: language,
  });
  const href = `/fr/books/${catalogueId}/read?${query}`;
  const manifest = {
    version: 1,
    permission: 'retain-offline',
    locale: 'fr',
    publicationTitle: 'Harbour crossing',
    resolution: {
      kind: 'publication',
      catalogueId,
      revisionId: release,
      sourceRevisionId: id(85),
      selectedLanguage: language,
      occurrence: {
        kind: 'chapter',
        availability: 'available',
        occurrenceId,
        parentId: null,
        position: 0,
        title: `Chapter ${index}`,
        selectedLanguage: language,
        target:
          source === 'document'
            ? { catalogueId, documentId: bodyId, revisionId, sha256: sha }
            : { threadId: id(86), postId: bodyId, revisionId, sha256: sha },
      },
      document: {
        encoding: 'base64',
        canonicalBytes: bytes.toString('base64'),
        sha256: sha,
        authorId: id(87),
        licence: 'CC0-1.0',
      },
    },
  };
  const entry = {
    href,
    publicationTitle: manifest.publicationTitle,
    chapterTitle: manifest.resolution.occurrence.title,
  };
  return { href, manifest, entry };
}

test('reopens two exact downloads and removes only the selected copy', async () => {
  await withStore(async (root) => {
    const first = fixture(1);
    const second = fixture(2, 'en');
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, first.href, first.manifest);
    await store.store(firstOwner, second.href, second.manifest);

    const reopened = new OfflineBookStore(root);
    expect(await reopened.read(firstOwner, first.href)).toEqual(first.manifest);
    expect(await reopened.read(firstOwner, second.href)).toEqual(second.manifest);
    const observations = await reopened.list(firstOwner);
    expect(observations.chapters).toHaveLength(2);
    expect(observations.chapters).toContainEqual(first.entry);
    expect(observations.chapters).toContainEqual(second.entry);

    await reopened.remove(firstOwner, first.href);
    await reopened.remove(firstOwner, first.href);
    expect(await reopened.read(firstOwner, first.href)).toBeNull();
    expect(await reopened.read(firstOwner, second.href)).toEqual(second.manifest);
    expect(await reopened.list(firstOwner)).toEqual({ chapters: [second.entry] });
  });
});

test('separates a manuscript and a Post even when their IDs, revision, bytes and language coincide', async () => {
  await withStore(async (root) => {
    const original = fixture(1, 'zh-Hant', 'document');
    const reused = fixture(1, 'zh-Hant');
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, original.href, original.manifest);
    expect(await store.read(firstOwner, reused.href)).toBeNull();
    await expect(store.store(firstOwner, reused.href, original.manifest)).rejects.toThrow();
    await expect(store.store(firstOwner, original.href, reused.manifest)).rejects.toThrow();
    await store.store(firstOwner, reused.href, reused.manifest);

    const resumed = new OfflineBookStore(root);
    expect(await resumed.read(firstOwner, original.href)).toEqual(original.manifest);
    expect(await resumed.read(firstOwner, reused.href)).toEqual(reused.manifest);
    expect(await resumed.read(firstOwner, original.href.replace('zh-Hant', 'zh-Hans'))).toBeNull();
    for (const owner of [secondOwner, anonymousOwner, otherOrigin]) {
      expect(await resumed.read(owner, original.href)).toBeNull();
      expect(await resumed.list(owner)).toEqual({ chapters: [] });
    }
    await resumed.remove(firstOwner, reused.href);
    expect(await resumed.list(firstOwner)).toEqual({ chapters: [original.entry] });
  });
});

test('revalidates a manuscript against the path and exact target before replacement and on disk', async () => {
  await withStore(async (root) => {
    const { href, manifest } = fixture(1, 'en', 'document');
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, href, manifest);
    const { resolution } = manifest;
    const { occurrence } = resolution;
    for (const change of [
      { catalogueId: id(99) },
      { documentId: id(98) },
      { revisionId: id(97) },
      { sha256: '0'.repeat(64) },
      { threadId: id(86), postId: id(41) },
    ]) {
      const target = { ...occurrence.target, ...change };
      const invalid = { ...manifest, resolution: { ...resolution, occurrence: { ...occurrence, target } } };
      await expect(store.store(firstOwner, href, invalid)).rejects.toThrow();
    }
    expect(await store.read(firstOwner, href)).toEqual(manifest);

    // Even a valid file checksum cannot authorize a different catalogue.
    const path = filename(root, firstOwner);
    const payload = { owner: firstOwner, href, manifest };
    Object.assign(occurrence.target, { catalogueId: id(99) });
    await writeFile(path, JSON.stringify({ version: 1, checksum: sha256(JSON.stringify(payload)), payload }));
    expect(await store.read(firstOwner, href)).toBeNull();
    expect(await store.list(firstOwner)).toEqual({ chapters: [] });
  });
});

test('rechecks scope before committing a queued write or removal', async () => {
  await withStore(async (root) => {
    const first = fixture(1);
    const second = fixture(2);
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, first.href, first.manifest);
    const retired = async () => {
      throw new Error('Website scope retired');
    };
    await expect(store.store(firstOwner, second.href, second.manifest, retired)).rejects.toThrow('scope retired');
    await expect(store.remove(firstOwner, first.href, retired)).rejects.toThrow('scope retired');
    expect(await store.list(firstOwner)).toEqual({ chapters: [first.entry] });
  });
});

test('keeps identical routes isolated across origins, accounts and the anonymous library', async () => {
  await withStore(async (root) => {
    const { href, manifest } = fixture(1);
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, href, manifest);
    const firstRecord = await readFile(filename(root, firstOwner));
    for (const owner of [secondOwner, otherOrigin, anonymousOwner]) {
      expect(await store.read(owner, href)).toBeNull();
      expect(await store.list(owner)).toEqual({ chapters: [] });

      await store.store(owner, href, { ...manifest, publicationTitle: 'Another library' });
      await store.remove(owner, href);
      expect(await store.read(firstOwner, href)).toEqual(manifest);

      await writeFile(filename(root, owner), firstRecord);
      expect(await store.read(owner, href)).toBeNull();
      expect(await store.list(owner)).toEqual({ chapters: [] });
    }
  });
});

test('rejects noncanonical paths and inadmissible replacements while preserving a complete download', async () => {
  await withStore(async (root) => {
    const { href, manifest } = fixture(1);
    const store = new OfflineBookStore(root);
    await store.store(firstOwner, href, manifest);
    const { resolution } = manifest;
    const invalid = [
      { ...manifest, version: 2 },
      { ...manifest, permission: 'read-online' },
      { ...manifest, locale: 'en' },
      { ...manifest, publicationTitle: 'a'.repeat(513) },
      { ...manifest, resolution: { ...resolution, sourceRevisionId: 'unbound' } },
      { ...manifest, resolution: { ...resolution, selectedLanguage: 'en' } },
      { ...manifest, resolution: { ...resolution, occurrence: { ...resolution.occurrence, occurrenceId: id(99) } } },
      { ...manifest, resolution: { ...resolution, document: { ...resolution.document, licence: 'CC-BY-4.0' } } },
      {
        ...manifest,
        resolution: {
          ...resolution,
          document: { ...resolution.document, canonicalBytes: resolution.document.canonicalBytes + '\n' },
        },
      },
      {
        ...manifest,
        resolution: {
          ...resolution,
          document: { ...resolution.document, canonicalBytes: Buffer.from('A different chapter').toString('base64') },
        },
      },
    ];
    for (const replacement of invalid) await expect(store.store(firstOwner, href, replacement)).rejects.toThrow();
    for (const address of [firstOwner.origin + href, href + '&language=fr', href + '#line', href + '&view=chapter'])
      await expect(store.store(firstOwner, address, manifest)).rejects.toThrow();
    expect(await store.read(firstOwner, href)).toEqual(manifest);
  });
});

test('omits corrupt metadata and body records and reuses a damaged slot without evicting another chapter', async () => {
  await withStore(async (root) => {
    const store = new OfflineBookStore(root);
    const parallelStore = new OfflineBookStore(root);
    const chapters = Array.from({ length: 9 }, (_, index) => fixture(index + 1));
    const outcomes = await Promise.allSettled(
      chapters.map(({ href, manifest }, index) =>
        (index % 2 === 0 ? store : parallelStore).store(firstOwner, href, manifest),
      ),
    );
    expect(outcomes.filter(({ status }) => status === 'fulfilled')).toHaveLength(8);
    const { href, manifest } = chapters[8]!;
    await expect(store.store(firstOwner, href, manifest)).rejects.toThrow(RangeError);

    const metadataFile = filename(root, firstOwner, 0);
    const bodyFile = filename(root, firstOwner, 1);
    await writeFile(metadataFile, (await readFile(metadataFile, 'utf8')).replace('Harbour crossing', 'Altered title'));
    await writeFile(bodyFile, Buffer.from([0xc0, 0x80]));
    expect(await store.read(firstOwner, chapters[0]!.href)).toBeNull();
    expect(await store.read(firstOwner, chapters[1]!.href)).toBeNull();
    expect((await store.list(firstOwner)).chapters).toHaveLength(6);

    await store.store(firstOwner, href, manifest);
    expect(await store.read(firstOwner, href)).toEqual(manifest);
    expect(await store.read(firstOwner, chapters[2]!.href)).toEqual(chapters[2]!.manifest);
    expect((await store.list(firstOwner)).chapters).toHaveLength(7);
  });
});

test.skipIf(process.platform === 'win32' || !process.geteuid?.())(
  'skips an unreadable chapter without blocking other chapters or reusing its slot',
  async () => {
    await withStore(async (root) => {
      const first = fixture(1);
      const second = fixture(2);
      const third = fixture(3);
      const store = new OfflineBookStore(root);
      await store.store(firstOwner, first.href, first.manifest);
      await store.store(firstOwner, second.href, second.manifest);

      const unreadable = filename(root, firstOwner);
      await chmod(unreadable, 0o000);
      try {
        await expect(readFile(unreadable)).rejects.toMatchObject({ code: 'EACCES' });
        expect(await store.list(firstOwner)).toEqual({ chapters: [second.entry] });
        expect(await store.read(firstOwner, first.href)).toBeNull();
        expect(await store.read(firstOwner, second.href)).toEqual(second.manifest);

        await store.store(firstOwner, third.href, third.manifest);
        await store.remove(firstOwner, second.href);
        expect(await store.read(firstOwner, second.href)).toBeNull();
        expect(await store.list(firstOwner)).toEqual({ chapters: [third.entry] });
      } finally {
        await chmod(unreadable, 0o600);
      }

      expect(await store.read(firstOwner, first.href)).toEqual(first.manifest);
      expect(await store.read(firstOwner, third.href)).toEqual(third.manifest);
    });
  },
);

test.skipIf(process.platform === 'win32')('does not follow linked records or scope directories', async () => {
  await withStore(async (root) => {
    const store = new OfflineBookStore(root);
    const { href, manifest } = fixture(1);
    await store.store(firstOwner, href, manifest);

    const path = filename(root, firstOwner);
    const relocated = path + '.relocated';
    await rename(path, relocated);
    await symlink(relocated, path);
    expect(await store.read(firstOwner, href)).toBeNull();
    expect(await store.list(firstOwner)).toEqual({ chapters: [] });

    const scope = directory(root, firstOwner);
    await rename(scope, scope + '.relocated');
    await symlink(scope + '.relocated', scope, 'dir');
    expect(await store.read(firstOwner, href)).toBeNull();
    await expect(store.store(firstOwner, href, manifest)).rejects.toThrow();
  });
});
