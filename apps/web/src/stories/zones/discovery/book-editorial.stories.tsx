import { chooseSelectValue } from '../../support/select-option';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { BookEditorialEntry } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useState } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookEditorialEntries } from '../../../zones/book-editorial-editor';

const workId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const title = 'The House by the Ferry';
const collection = (suffix: string, label: string) => {
  const id = '0192f3a0-6c1e-7b2a-9d4e-0000000000' + suffix;
  return {
    key: { owner: 'semantic', kind: 'collection', route: 0, id },
    summary: {
      kind: 'subject',
      value: {
        id,
        type: 'collection',
        types: ['collection'],
        label: { value: label, language: 'en' },
        creativeWork: false,
        cover: null,
      },
    },
    labels: { en: label },
  };
};
const related = collection('42', 'Harbour stories');
const other = collection('38', 'Crossing the river');
const featured = { id: 'ferry', workId, note: { en: 'Three generations look after the same empty house.' } };

function Editorial() {
  const [value, change] = useState<BookEditorialEntry[]>([featured]);
  useLayoutEffect(() => {
    const release = prepareStoryServerRequests();
    const original = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.pathname === '/api/search/suggestions' && url.searchParams.get('id') === workId) {
        return Response.json({
          id: workId,
          state: 'ready',
          type: 'schema:Book',
          labels: { en: title },
          typeLabels: { en: 'Book' },
        });
      }
      if (url.origin === 'http://kernel.local' && url.pathname === '/v1/subjects:search') {
        const request = new Request(input, init);
        const query = await request.json();
        const filter = query.collectionDirectory;
        if (
          request.headers.has('authorization') ||
          filter?.presentationKind !== 'schema:Book' ||
          (filter.subject && filter.subject !== workId)
        )
          return new Response(null, { status: 403 });
        const first = !query.cursor && !filter.subject;
        return Response.json({
          hits: first ? [other] : [related],
          kinds: { values: [], next: null },
          next: first ? 'page-2' : null,
          as_of: '2026-10-30T12:00:00Z',
        });
      }
      return original(input, init);
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
      release();
    };
  }, []);
  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-8">
      <BookEditorialEntries
        field={{ type: 'custom', render: () => <></> }}
        id="featured"
        name="entries"
        locale={getLocale()}
        section="featured"
        value={value}
        onChange={change}
      />
    </main>
  );
}

export default {
  title: 'Zones/Books/Editorial selections',
  component: Editorial,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Editorial>;
export const Featured: StoryObj<typeof Editorial> = {};

export const ChangeCollection: StoryObj<typeof Editorial> = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText(title)).toBeVisible();
    const group = within(canvas.getByRole('group', { name: m.bd_collection_browse() }));
    const body = within(canvasElement.ownerDocument.body);
    const picker = () => body.findByRole('combobox', { name: m.collection_discovery_heading() });
    await userEvent.click(group.getByRole('button', { name: m.feeds_choose_collection() }));
    await chooseSelectValue(await picker(), other.key.id);
    await expect(body.getByRole('button', { name: m.collection_picker_use() })).toBeVisible();
    await userEvent.click(
      body.getByRole('button', {
        name: (name) =>
          name.endsWith([m.library_window_number({ page: 2 }), m.collection_discovery_heading()].join(' · ')),
      }),
    );
    await chooseSelectValue(await picker(), related.key.id);
    await userEvent.click(body.getByRole('button', { name: m.collection_picker_use() }));
    await expect(group.getByText('Harbour stories')).toBeVisible();
    await userEvent.click(await group.findByRole('button', { name: m.catalogue_terms_action() }));
    await chooseSelectValue(await picker(), other.key.id);
    await userEvent.click(body.getByRole('button', { name: m.bd_collection_work() }));
    await expect(body.queryByRole('button', { name: m.collection_picker_use() })).toBeNull();
    const refreshed = await picker();
    await userEvent.click(refreshed);
    await expect(await body.findByRole('option', { name: 'Harbour stories' })).toBeInTheDocument();
    await expect(body.queryByRole('option', { name: 'Crossing the river' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(refreshed).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(group.getByRole('button', { name: m.catalogue_terms_action() })).toHaveFocus());
    await expect(group.getByText('Harbour stories')).toBeVisible();
  },
};
