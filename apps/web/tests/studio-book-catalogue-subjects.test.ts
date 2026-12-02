import { expect, mock, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { editionDocumentDigest } from '../src/content-editions/edition-model';
import type { DraftSave, StudioPort, StudioSelection } from '../src/studio/contract';
import { StudioController } from '../src/studio/controller';

const id = (tail: string) => `0192f3a0-6c1e-7b2a-9d4e-0000000000${tail}`;

test('the private Book opening saves chosen Subjects through the exact existing draft write', async () => {
  const postId = id('01');
  const revisionId = id('02');
  const body = fromPlainText('Opening of the same book');
  const opening: StudioSelection = {
    visibility: 'draft',
    native: { threadId: id('03'), boardId: id('04'), licence: 'CC-BY-4.0', subjectIds: [] },
    permissions: { edit: true, publish: false },
    revision: {
      exact: { postId, revisionId, sha256: await editionDocumentDigest(body) },
      title: 'The Book',
      savedAt: '2026-12-02T00:00:00Z',
      body,
      mediaIds: [],
    },
  };
  let eligible = true;
  let loseReceipt = true;
  const unexpected = async (): Promise<never> => {
    throw new Error('Unexpected operation');
  };
  const saveDraft = mock(async (request: DraftSave) => {
    if (loseReceipt) {
      loseReceipt = false;
      return { ok: false as const, error: { kind: 'uncertain' as const, message: 'Missing receipt' } };
    }
    return {
      ok: true as const,
      value: {
        ...opening,
        native: { ...opening.native!, subjectIds: request.native!.subjectIds },
        revision: { ...opening.revision, exact: { ...opening.revision.exact, revisionId: id('05') } },
      },
    };
  });
  const port: StudioPort = {
    isCurrent: () => true,
    canEditBookCatalogueSubjects: (target) => eligible && target === postId,
    saveDraft,
    documents: unexpected,
    open: unexpected,
    createDraft: unexpected,
    reviewPublication: unexpected,
    publish: unexpected,
    publications: unexpected,
    versions: unexpected,
    revision: unexpected,
  };
  const controller = new StudioController(
    {
      visitKey: 'book',
      projectId: postId,
      title: opening.revision.title,
      profile: { kind: 'book', structure: null },
      initialSelection: opening,
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: false,
      canPublish: false,
    },
    port,
  );
  const disconnect = controller.connect();
  try {
    const working = controller.snapshot().selected!;
    const subject = id('06');
    expect(working.body.profile).toBe('blocks');
    controller.setDeviceNativeBlocked(true);
    expect(await controller.saveBookCatalogueSubjects([subject])).toBe(false);
    controller.setDeviceNativeBlocked(false);
    expect(await controller.saveBookCatalogueSubjects([subject])).toBe(false);
    expect(saveDraft.mock.calls[0]?.[0]).toMatchObject({
      projectId: postId,
      postId,
      expectedRevisionId: revisionId,
      body,
      native: { subjectIds: [subject], visibility: 'draft' },
    });
    expect(await controller.saveBookCatalogueSubjects([id('07')])).toBe(false);
    expect(await controller.retry()).toBe(true);
    expect(saveDraft.mock.calls[1]?.[0]).toBe(saveDraft.mock.calls[0]?.[0]);
    const saved = controller.snapshot().selected!;
    expect(saved.source.native?.subjectIds).toEqual([subject]);
    expect(saved.source.revision.exact.postId).toBe(postId);
    expect(saved.body).toBe(working.body);
    expect(saved.editorGeneration).toBe(working.editorGeneration);
    expect(saved.dirty).toBe(false);

    eligible = false;
    expect(await controller.saveBookCatalogueSubjects([id('07')])).toBe(false);
    expect(saveDraft).toHaveBeenCalledTimes(2);
  } finally {
    disconnect();
  }
});
