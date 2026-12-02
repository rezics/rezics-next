import { afterAll, expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import type { NarrataChoice, NarrataChoiceCommand, NarrataChoicePort } from './narrata-choice';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { fireEvent, getByRole, waitFor } = await import('@testing-library/dom');
const { NarrataChoiceEditor } = await import('./narrata-choice-view');
afterAll(() => dom.restore());

test.each([false, true])('retries the same choice command and keeps a stale marker staged (%s)', async (stale) => {
  const pointId = 'choice-point:' + 'a'.repeat(32);
  const optionId = 'option:' + 'b'.repeat(32);
  const context = {
    projectId: 'work',
    chapterOccurrenceId: 'chapter',
    document: { postId: 'post', revisionId: 'revision', sha256: 'a'.repeat(64) },
    language: 'zh-Hant',
  };
  const body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: 'opening' }, content: [{ type: 'text', text: 'At the harbor' }] },
        {
          type: 'paragraph',
          attrs: { id: 'remainder' },
          content: [{ type: 'text', text: 'The tide begins to turn.' }],
        },
      ],
    },
  });
  const commands: NarrataChoiceCommand[] = [];
  const placement: { choice: NarrataChoice; afterBlockId: string | undefined; fallback: string }[] = [];
  let current = true;
  const port: NarrataChoicePort = {
    load: async () => ({
      ok: true,
      value: { revision: 'author-revision', choices: [], destinations: [{ id: 'dock', label: 'Docks' }] },
    }),
    save: async (command) => {
      commands.push(command);
      if (commands.length === 1) {
        return { ok: false, error: { kind: 'uncertain', message: 'Choice save could not be confirmed.' } };
      }
      current = !stale;
      return {
        ok: true,
        value: {
          revision: 'next-revision',
          choice: {
            id: pointId,
            markerId: command.markerId,
            options: command.options.map((option) => ({ ...option, id: optionId })),
          },
        },
      };
    },
  };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const click = (name: string) => act(async () => getByRole(document.body, 'button', { name }).click());
  try {
    await act(async () =>
      root.render(
        <NarrataChoiceEditor
          body={body}
          context={context}
          disabled={false}
          locale="en"
          port={port}
          isCurrent={(reviewed) => current && reviewed === body}
          place={(reviewed, choice, afterBlockId, fallback) => {
            expect(reviewed).toBe(body);
            placement.push({ choice, afterBlockId, fallback });
            return true;
          }}
        />,
      ),
    );
    await click('Choices');
    await waitFor(() => getByRole(document.body, 'button', { name: 'Add choice' }));
    await click('Add choice');
    await act(async () => {
      fireEvent.change(getByRole(document.body, 'textbox', { name: 'Label' }), {
        target: { value: 'Go to the docks' },
      });
      fireEvent.change(getByRole(document.body, 'combobox', { name: 'Destination' }), { target: { value: 'dock' } });
      fireEvent.change(getByRole(document.body, 'combobox', { name: 'Place after' }), { target: { value: 'opening' } });
    });
    await click('Save choice');
    expect(getByRole(document.body, 'alert').textContent).toContain('could not be confirmed');
    expect(placement).toEqual([]);
    await click('Try again');
    expect(commands).toHaveLength(2);
    expect(commands[1]).toBe(commands[0]);
    expect(commands[0]).toMatchObject({
      context,
      expectedAuthorRevision: 'author-revision',
      afterBlockId: 'opening',
      options: [{ label: 'Go to the docks', destinationId: 'dock' }],
    });
    if (stale) {
      expect(placement).toEqual([]);
    } else {
      expect(placement).toMatchObject([
        {
          choice: { id: pointId, markerId: commands[0]!.markerId, options: [{ id: optionId }] },
          afterBlockId: 'opening',
          fallback: '互動選擇',
        },
      ]);
    }
    expect(getByRole(host, 'status').textContent).toContain(stale ? 'The choice was staged' : 'Save the chapter draft');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
