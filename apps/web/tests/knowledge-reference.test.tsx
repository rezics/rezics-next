import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, expect, mock, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { Children, isValidElement, type ReactNode } from 'react';
import { harness, viewer, csrfToken, credential, access } from './knowledge-history-harness';
import { m } from '../src/paraglide/messages.js';
import type { KnowledgePrivateOperations } from '../src/knowledge/private-page';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import { writeReference } from '../src/knowledge/reference-model';

const selectModule = { ...(await import('@rezics/ui/shadcn/select')) };
mock.module('@rezics/ui/shadcn/select', () => ({
  ...selectModule,
  // Keep the authoring command test independent of popup layout. Storybook exercises the real select.
  Select: ({
    children,
    disabled,
    items,
    onValueChange,
    value,
  }: {
    children: ReactNode;
    disabled: boolean;
    items: readonly { value: string | null; label: string }[];
    onValueChange: (value: string | null) => void;
    value: string | null;
  }) => {
    const trigger = Children.toArray(children)[0];
    const id = isValidElement<{ id?: string }>(trigger) ? trigger.props.id : undefined;
    return (
      <select
        id={id}
        disabled={disabled}
        value={value ?? ''}
        onChange={(event) => onValueChange(event.currentTarget.value || null)}
      >
        {items.map((item) => (
          <option key={item.value ?? ''} value={item.value ?? ''}>
            {item.label}
          </option>
        ))}
      </select>
    );
  },
}));
afterAll(() => mock.module('@rezics/ui/shadcn/select', () => selectModule));

const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const revisionA = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const revisionB = '0192f3a0-6c1e-7b2a-9d4e-000000000013';
const revisionC = '0192f3a0-6c1e-7b2a-9d4e-000000000014';
const theoremDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000015';
const address = { kind: 'resume' as const, notebookId, documentId };
function head(): KnowledgePrivateHead {
  const body = fromPlainText('A copied problem with its original source block.', 'blocks');
  const draft = writeReference(
    { body, references: [] },
    {
      id: 'copied-theorem',
      role: 'uses',
      sourceBlockId: body.doc.content![0]!.attrs!.id as string,
      target: {
        kind: 'revision',
        documentId: theoremDocumentId,
        revisionId: revisionA,
        sha256: 'a'.repeat(64),
        blockId: 'statement',
      },
    },
    'Original exact theorem',
  );
  return {
    ...draft,
    accountId: viewer,
    notebookId,
    documentId,
    revisionId: revisionA,
    publicationId: null,
    title: 'Copied problem',
    language: 'en',
    licence: 'CC-BY-4.0',
    subjectIds: [notebookId],
  };
}
function operations(
  current: () => KnowledgePrivateHead,
  overrides: Partial<KnowledgePrivateOperations> = {},
): KnowledgePrivateOperations {
  return {
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({ state: 'ready', viewer, csrfToken, credential, head: current() }),
    createNotebook: async () => ({ state: 'unavailable' }),
    listNotebooks: async () => ({ state: 'unavailable' }),
    readOutline: async () => ({ state: 'unavailable' }),
    createDocument: async () => ({ state: 'unavailable' }),
    revise: async () => ({ state: 'uncertain' }),
    selectPublication: async () => ({ state: 'unavailable' }),
    ...overrides,
  };
}
async function choose(label: string, value: string) {
  const { act } = await import('react');
  const select = [...document.querySelectorAll('select')].find(
    (node) => node.labels?.[0]?.textContent?.trim() === label,
  )!;
  await act(async () => {
    select.value = value;
    const EventClass = select.ownerDocument.defaultView!.Event;
    select.dispatchEvent(new EventClass('change', { bubbles: true }));
  });
}
test('author exact definition beside a copied theorem; conflict reread retains manifest and exact retry freezes it', async () => {
  const page = await harness();
  let saved = head();
  let reads = 0;
  const commands: Parameters<KnowledgePrivateOperations['revise']>[0][] = [];
  const ops = operations(
    () => {
      reads++;
      return reads === 1 ? saved : { ...saved, revisionId: revisionB, title: 'Server head' };
    },
    {
      revise: async (intent) => {
        commands.push(intent);
        return commands.length === 1 ? { state: 'conflict', status: 412 } : { state: 'uncertain' };
      },
    },
  );
  try {
    const view = await page.mount(address, ops);
    await view.findText('Original exact theorem');
    await view.click(view.button('Add reference'));
    await choose(m.knowledge_reference_kind(), 'revision');
    await view.setInput(await view.findInput('Document ID'), documentId);
    await view.setInput(await view.findInput('Revision ID'), revisionC);
    await view.setInput(await view.findInput('SHA-256 digest'), 'b'.repeat(64));
    await view.setInput(await view.findInput(m.knowledge_reference_label()), 'Exact definition');
    expect(view.button('Save revision').disabled).toBe(true);
    await view.click(view.button('Apply reference'));
    await view.click(view.button('Save revision'));
    await view.findText(m.knowledge_private_conflict());
    await view.click(view.button(m.knowledge_private_reread()));
    await view.findText(m.knowledge_private_review_current_head());
    await view.click(view.button(m.knowledge_private_use_reviewed_head()));
    await view.click(view.button(m.knowledge_private_save()));
    await view.findText(m.knowledge_private_save_unconfirmed());
    await view.click(view.button(m.knowledge_private_retry_save()));
    expect(commands).toHaveLength(3);
    expect(commands[1]).toBe(commands[2]);
    expect(Object.isFrozen(commands[1]!.references)).toBe(true);
    expect(commands[1]!.expectedHeadRevisionId).toBe(revisionB);
    expect(commands[1]!.references[0]).toEqual(saved.references![0]);
    expect(commands[1]!.body.doc.content![0]).toEqual(saved.body.doc.content![0]);
    expect(commands[1]!.references[1]!.target).toEqual({
      kind: 'revision',
      documentId,
      revisionId: revisionC,
      sha256: 'b'.repeat(64),
    });
  } finally {
    await page.close();
  }
});
test('reference repair blocks save until explicitly restoring the orphan; saved publication review retains exact identity', async () => {
  const page = await harness();
  let saved = head();
  saved = {
    ...saved,
    body: { ...saved.body, doc: { ...saved.body.doc, content: saved.body.doc.content!.slice(0, 1) } },
  };
  const published: unknown[] = [];
  const ops = operations(() => saved, {
    revise: async (intent) => {
      saved = { ...saved, ...intent, revisionId: revisionB };
      return { state: 'acknowledged', receipt: { documentId, revisionId: revisionB } };
    },
    preview: async () => {
      const { revisionId, title, language, licence, subjectIds, body, references } = saved;
      return {
        state: 'ready',
        preview: {
          previewSha256: 'b'.repeat(64),
          document: {
            documentId,
            revisionId,
            title,
            language,
            licence,
            subjectIds,
            body,
            references: references ?? [],
            sourceSha256: 'a'.repeat(64),
            subjectId: notebookId,
          },
        },
      };
    },
    selectPublication: async (intent) => {
      published.push(intent);
      saved = { ...saved, publicationId: revisionC };
      return { state: 'acknowledged', receipt: { documentId, publicationId: revisionC, revisionId: revisionB } };
    },
  });
  try {
    const view = await page.mount(address, ops);
    await view.findText('Review reference repairs before saving.');
    await view.setInput(await view.findInput('Document title'), 'Repaired problem');
    expect(view.button('Save revision').disabled).toBe(true);
    await view.click(view.button('Restore missing citation component'));
    await view.click(view.button('Save revision'));
    await view.findText(m.knowledge_private_readback_confirmed({}, { locale: 'en' }));
    expect(saved.references![0]!.target?.kind).toBe('revision');
    await view.click(view.button(m.knowledge_publication_review()));
    view.expectText('Exact revision');
    view.expectText(shortenIdentifier('a'.repeat(64)));
    await view.click(view.button('Publish this exact version'));
    await view.findText(m.knowledge_publication_observed({}, { locale: 'en' }));
    expect(published[0]).toMatchObject({ revisionId: revisionB, previewSha256: 'b'.repeat(64) });
  } finally {
    await page.close();
  }
});
test('selected inspection retains only one result and retires late results on locale, session, exposure, source and address replacement', async () => {
  for (const change of ['locale', 'session', 'exposure', 'source', 'address'] as const) {
    const page = await harness();
    const saved = head();
    let calls = 0;
    let resolve!: (value: {
      state: 'ready';
      documentId: string;
      revisionId: string;
      sha256: string;
      title: string;
      body: KnowledgePrivateHead['body'];
    }) => void;
    const promise = new Promise<Parameters<typeof resolve>[0]>((yes) => {
      resolve = yes;
    });
    const ops = operations(() => saved, {
      inspectReference: async () => {
        calls++;
        return promise;
      },
    });
    try {
      const view = await page.mount(address, ops);
      await view.findText('Original exact theorem');
      expect(calls).toBe(0);
      await view.click(view.button('Inspect target'));
      expect(calls).toBe(1);
      const nextAccess =
        change === 'session'
          ? { ...access, csrfToken: 'next-csrf' }
          : change === 'exposure'
            ? { ...access, owner: 'next-exposure' }
            : access;
      await page.replace(
        change === 'address' ? { ...address, documentId: revisionC } : address,
        change === 'source' ? { ...ops } : ops,
        nextAccess,
        change === 'locale' ? 'de' : 'en',
      );
      resolve({
        state: 'ready',
        documentId: theoremDocumentId,
        revisionId: revisionA,
        sha256: 'a'.repeat(64),
        title: 'Retired target secret',
        body: saved.body,
      });
      await page.flush();
      expect(document.body.textContent).not.toContain('Retired target secret');
    } finally {
      await page.close();
    }
  }
});

test('editing a private inspection address retires the read even when the same address is retyped', async () => {
  const page = await harness();
  const saved = head();
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const requests: (string | null)[] = [];
  try {
    const view = await page.mount(
      address,
      operations(() => saved, {
        inspectReference: async ({ notebookId }) => {
          requests.push(notebookId);
          if (!notebookId) return { state: 'unavailable' };
          await pending;
          return {
            state: 'ready',
            documentId: theoremDocumentId,
            revisionId: revisionA,
            sha256: 'a'.repeat(64),
            title: 'Previous notebook result',
            body: saved.body,
          };
        },
      }),
    );
    await view.findText('Original exact theorem');
    await view.click(view.button('Inspect target'));
    const field = await view.findInput('Private document link or notebook ID');
    field.closest('details')!.open = true;
    await view.setInput(field, `/en/knowledge/notebooks/${notebookId}/documents/${theoremDocumentId}`);
    await view.click(view.button('Private inspection'));
    await view.setInput(field, revisionC);
    await view.setInput(field, notebookId);
    finish();
    await page.flush();
    view.expectMissingText('Previous notebook result');
    expect(requests).toEqual([null, notebookId]);
    await view.click(view.button('Private inspection'));
    await view.findText('Previous notebook result');
    await view.setInput(field, revisionC);
    view.expectMissingText('Previous notebook result');
  } finally {
    await page.close();
  }
});
