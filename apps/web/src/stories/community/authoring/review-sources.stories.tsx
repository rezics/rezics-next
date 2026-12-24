import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { expect, screen, userEvent, within } from 'storybook/test';
import { prepareBookShowcase, summaryDraft } from '../../../kernel/fake/book-showcase';
import { atlasEditorial, book, bookId, bookRealm } from '../../../kernel/fixtures/book-showcase';
import { sessionQueryKey } from '../../../reader/lifetime/index';
import { m } from '../../../paraglide/messages.js';
import { InlinePostEditor } from '../../../threads/composer';

const meta = { title: 'Community/Authoring/Review sources', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;

function SummaryEditor({ placeId = PAGE_GLOBAL_CONTEXT }: { placeId?: string }) {
  const [client] = useState(() => {
    const value = new QueryClient();
    value.setQueryData(sessionQueryKey, { state: 'signed-in', subject: bookId(2110), csrfToken: 'prepared-session' });
    return value;
  });
  useLayoutEffect(() => prepareBookShowcase('summary-sources'), []);
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8">
        <h1 className="text-xl font-semibold">{book.label}</h1>
        <InlinePostEditor
          initialTitle="Reading the maps"
          initialBody={summaryDraft}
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
    await expect(screen.getByRole('link', { name: /1\. A city worth getting lost in/ })).toHaveAttribute(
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
    await expect(screen.getByText(m.review_sources_empty())).toBeVisible();
    await expect(screen.queryByRole('link', { name: m.review_sources_newer() })).toBeNull();
    await expect(screen.queryByRole('button', { name: m.review_sources_brief() })).toBeNull();
  },
};
