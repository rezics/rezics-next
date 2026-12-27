import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromMarkdown } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { prepareBookShowcase, summaryDraft } from '../../../kernel/fake/book-showcase';
import { atlasEditorial, book, bookId, bookRealm } from '../../../kernel/fixtures/book-showcase';
import { sessionQueryKey } from '../../../reader/lifetime/index';
import { m } from '../../../paraglide/messages.js';
import { InlinePostEditor } from '../../../threads/composer';
import { exactRevisionHref } from '../../../threads/exact-revision-href';

const meta = { title: 'Community/Authoring/Review sources', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;

const site = globalThis.location?.origin ?? 'https://rezics.com';
const field = site + exactRevisionHref({ postId: bookId(1200), revisionId: bookId(1400) }, 'en');
const okabe = site + exactRevisionHref({ postId: bookId(1201), revisionId: bookId(1401) }, 'en');
const repeated = fromMarkdown(`[Gwen Field](${field}) traces the fish market from one drawing to the next.

When the illustrator leaves a building out, [Mira Okabe](${okabe}) looks for clues in the street names.

>!The [last map](${field}) gives away the ending.!<

On the return journey, [Gwen *Field*](${field}) finds the changing narrators slow going.`);

function writer() {
  const client = new QueryClient();
  client.setQueryData(sessionQueryKey, { state: 'signed-in', subject: bookId(2110), csrfToken: 'prepared-session' });
  return client;
}

function SummaryEditor({ placeId = PAGE_GLOBAL_CONTEXT, session }: { placeId?: string; session?: QueryClient }) {
  const [client] = useState(() => session ?? writer());
  useLayoutEffect(() => prepareBookShowcase('summary-sources'), []);
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8">
        <h1 className="text-xl font-semibold">{book.label}</h1>
        <InlinePostEditor
          initialTitle="Reading the maps"
          initialBody={placeId === bookRealm ? repeated : summaryDraft}
          reviewScope={{ subjectId: book.id, placeId }}
          revisionId={atlasEditorial.revisionId}
          containerId={bookId(2152)}
          idempotencyKey={bookId(2252)}
          onSubmit={async () => ({ ok: false, reason: 'unavailable' })}
          onSuccess={() => undefined}
          onCancel={() => undefined}
        />
      </main>
    </QueryClientProvider>
  );
}

export const ChangedAndWithdrawn: StoryObj<typeof meta> = {
  render: () => <SummaryEditor />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const launcher = await canvas.findByRole('button', { name: m.review_sources_open() });
    await userEvent.click(launcher);
    await expect(await screen.findByText(m.review_sources_unavailable())).toBeVisible();
    await expect(screen.getByRole('link', { name: m.review_sources_newer() })).toHaveAttribute(
      'href',
      expect.stringContaining(bookId(2250)),
    );
    await expect(screen.getByRole('link', { name: /1\. Gwen Field/ })).toHaveAttribute(
      'href',
      expect.stringContaining(bookId(1400)),
    );
  },
};

export const OtherPlace: StoryObj<typeof meta> = {
  render: () => <SummaryEditor placeId={bookRealm} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.review_sources_open() }));
    await expect(await screen.findByText(m.review_sources_outside())).toBeVisible();
    await expect(screen.getByText(m.review_sources_unavailable())).toBeVisible();
    await expect(screen.getByRole('button', { name: m.review_sources_find() + ' (2) · 1. Gwen Field' })).toBeEnabled();
    await expect(screen.getByText(m.review_sources_empty())).toBeVisible();
    await expect(screen.queryByRole('link', { name: m.review_sources_newer() })).toBeNull();
    await expect(screen.queryByRole('button', { name: m.review_sources_brief() })).toBeNull();
  },
};

async function openUses(launcher: HTMLElement) {
  await userEvent.click(launcher);
  const find = await screen.findByRole('button', { name: m.review_sources_find() + ' (2) · 1. Gwen Field' });
  find.focus();
  await userEvent.keyboard('{Enter}');
  const second = await screen.findByText(
    m.review_sources_use({ index: 2, count: 2 }) + ' · Gwen Field finds the changing narrators slow going.',
  );
  return second.closest<HTMLElement>('button, [role="menuitem"]')!;
}

export const DraftChanged: StoryObj<typeof meta> = {
  tags: ['interaction'],
  render: () => <SummaryEditor placeId={bookRealm} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const launcher = await canvas.findByRole('button', { name: m.review_sources_open() });
    const body = await canvas.findByRole('textbox', { name: m.thread_new_body_label() });
    const original = body.textContent;
    const returnToSecond = async (prefix: string) => {
      const choice = await openUses(launcher);
      choice.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(body).toHaveFocus());
      const caret = document.getSelection()!.getRangeAt(0).cloneRange();
      await expect(caret.collapsed).toBe(true);
      caret.setStart(body, 0);
      await expect(caret.toString().endsWith(prefix)).toBe(true);
    };
    const prefix = 'On the return journey, ';
    await returnToSecond(prefix);
    await expect(body.textContent).toBe(original);

    // A transaction can change the editor before the next debounced snapshot is ready.
    const { editor } = body as HTMLElement & {
      editor: {
        state: { selection: { from: number } };
        commands: { insertContentAt(at: number, text: string): boolean };
      };
    };
    const start = editor.state.selection.from - prefix.length;
    const oldChoice = await openUses(launcher);
    const edit = 'The maps shift. ';
    editor.commands.insertContentAt(start, edit);
    await waitFor(() => expect(oldChoice).not.toBeInTheDocument());
    await waitFor(() => expect(launcher).toBeEnabled());
    await returnToSecond(edit + prefix);
  },
};

export const WriterChanged: StoryObj<typeof meta> = {
  tags: ['interaction'],
  render: () => <SummaryEditor placeId={bookRealm} />,
  play: async ({ canvasElement, mount }) => {
    const client = writer();
    await mount(<SummaryEditor session={client} placeId={bookRealm} />);
    const canvas = within(canvasElement);
    const launcher = await canvas.findByRole('button', { name: m.review_sources_open() });
    const choice = await openUses(launcher);
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject: bookId(2111), csrfToken: 'next-session' });
    await expect(await canvas.findByText(m.thread_authoring_session_changed())).toBeVisible();
    await expect(choice).not.toBeInTheDocument();
    await expect(screen.queryByText(/Gwen Field/)).toBeNull();
  },
};
