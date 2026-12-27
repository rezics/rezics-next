import { fromPlainText } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { authoredReadingPage, prepareDiscussionControls } from '../../../kernel/fake/thread-reading-page';
import realm from '../../../kernel/recorded/realm.json';
import owned from '../../../kernel/recorded/thread-owned.json';
import { m } from '../../../paraglide/messages.js';
import { threadHref } from '../../../threads/thread-href';
import type { ReadingPage } from '../../../threads/thread-page';
import { PageStory } from '../../page';

const title = 'How well did the model translate the last chapter?';
const prose = 'I compared two passages with the published translation. The last line changes the tone.';
const author = owned.thread.authorId;
const id = (n: number) => '0193af62-81f1-734c-807e-' + String(n).padStart(12, '0');
const subjects = [
  { id: id(1), name: 'The Glass Orchard', type: 'schema:Book', kind: 'Book' },
  { id: id(2), name: 'Tessa Ward', type: 'schema:Person', kind: 'Translator' },
  { id: id(3), name: 'Atlas', type: 'rezics:AIModel', kind: 'AI model' },
  { id: id(4), name: 'Meridian', type: 'rezics:AIModel', kind: 'AI model' },
  { id: id(5), name: 'Meridian', type: 'rezics:AIModel', kind: 'AI model' },
];
type Scenario = 'fixed' | 'opaque' | 'optional' | 'uncertain';
type Revision = { subjectIds?: string[]; body: unknown; mediaIds: string[] };
let submissions: { payload: Revision; key: string | null; match: string | null }[] = [];
let installed: string | undefined;

function prepare(scenario: Scenario) {
  const release = prepareStoryServerRequests();
  submissions = [];
  installed = undefined;
  const base = owned.thread as unknown as ReadingPage['thread'];
  if (base.firstPost.availability !== 'available') throw new Error('Expected a readable opening');
  const subjectIds = scenario === 'optional' ? [id(3)] : [id(1), id(2), id(3)];
  if (scenario === 'opaque') subjectIds.push(id(4), id(5), id(6), id(7), id(8), id(9), id(10));
  const thread = {
    ...base,
    title,
    subjectIds,
    placeId: realm.realm.realmId,
    firstPost: { ...base.firstPost, body: fromPlainText(prose, 'blocks'), subjectIds },
  };
  const previous = globalThis.fetch;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { pathname, searchParams, origin } = new URL(request.url);
    if (pathname === '/api/search/suggestions') {
      const q = searchParams.get('q')?.toLowerCase();
      return Response.json({
        types: { 'rezics:AIModel': { en: 'AI model' } },
        subjects: subjects
          .filter((item) => q && item.name.toLowerCase().includes(q))
          .map((item) => ({ id: item.id, labels: { en: item.name }, type: item.type, facts: {}, summary: null })),
      });
    }
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (pathname === '/v1/threads/' + thread.id) return Response.json({ thread });
    if (pathname === '/v1/threads/' + thread.id + '/reading-page') {
      const page = authoredReadingPage(thread, [], [{ id: author, displayName: 'Lina', handle: 'lina', avatar: null }]);
      const account = request.headers.has('authorization') ? author : undefined;
      prepareDiscussionControls(page, account);
      if (account) {
        page.openingReferences = {
          revisionId: thread.firstPost.revisionId,
          primarySubjectId: scenario === 'optional' ? null : id(1),
        };
        installed = page.openingReferences.revisionId;
      }
      return Response.json(page);
    }
    if (pathname === '/v1/subjects/previews') {
      const ids = searchParams.get('ids')?.split(',') ?? [];
      if (ids.length > 8 || !request.headers.has('authorization')) return new Response(null, { status: 403 });
      return Response.json({
        previews: ids.flatMap((original) => {
          const item = subjects.find((row) => row.id === original);
          if (original === id(9))
            return [
              {
                original,
                summary: { id: id(99), label: { value: 'Redirect destination' }, types: ['schema:Book'], cover: null },
                typeLabel: 'Book',
                artwork: [],
              },
            ];
          if (!item) return [];
          return [
            {
              original,
              summary: { id: original, label: { value: item.name }, types: [item.type], cover: null },
              typeLabel: item.kind,
              artwork: [],
            },
          ];
        }),
      });
    }
    const item = subjects.find((row) => pathname === '/v1/subjects/' + row.id);
    if (item)
      return Response.json({
        subject: { id: item.id, type: item.type, labels: { en: item.name } },
        summary: { id: item.id, types: [item.type], label: { value: item.name }, cover: null },
      });
    if (request.method === 'POST' && pathname === '/v1/posts/' + thread.firstPost.id + '/revisions') {
      const payload = (await request.json()) as Revision;
      submissions.push({
        payload,
        key: request.headers.get('idempotency-key'),
        match: request.headers.get('if-match'),
      });
      if (payload.subjectIds) thread.subjectIds = thread.firstPost.subjectIds = payload.subjectIds;
      thread.firstPost.revisionId = id(100);
      if (scenario === 'uncertain' && submissions.length === 1) throw new Error('Opening response interrupted');
      return Response.json({ post: thread.firstPost });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previous;
    release();
  };
}

const meta = {
  title: 'Community/Threads/Opening links',
  id: 'pages-community-opening-links',
  component: PageStory,
  parameters: { layout: 'fullscreen' },
  args: {
    path: threadHref({ id: owned.thread.id, title }),
    accountId: author,
    visitor: 'Signed In',
    credentialMode: 'session',
    prepareFixture: () => prepare('fixed'),
  },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function edit(canvasElement: HTMLElement, expected = 'Atlas') {
  const ui = within(canvasElement);
  const screen = within(canvasElement.ownerDocument.body);
  await userEvent.click(await ui.findByRole('button', { name: m.thread_content_more_actions() + ': ' + title }));
  await userEvent.click(await screen.findByText(m.thread_content_edit(), { exact: true }));
  const summary = await ui.findByText(m.thread_opening_links_title(), { selector: 'summary' });
  await userEvent.click(summary);
  const links = within(await ui.findByRole('list', { name: m.thread_opening_links_title() }));
  await links.findByText(expected);
  const save = await ui.findByRole('button', { name: m.thread_edit_save() });
  summary.scrollIntoView({ block: 'start' });
  return { ui, screen, links, save };
}

async function readback(ui: ReturnType<typeof within>, expected: string[]) {
  await waitFor(() => expect(installed).toBe(id(100)));
  await waitFor(() => expect(ui.queryByRole('button', { name: m.thread_edit_save() })).toBeNull());
  await expect(submissions[0]?.match).toBe(JSON.stringify(owned.thread.firstPost.revisionId));
  await expect(submissions[0]?.payload.subjectIds).toEqual(expected);
  await expect(submissions[0]?.payload).not.toHaveProperty('title');
  await waitFor(() => expect(ui.getByText(prose)).toBeVisible());
}

export const EditOpening: Story = {
  play: async ({ canvasElement }) => {
    const { links, save } = await edit(canvasElement);
    await expect(save).toBeDisabled();
    await expect(links.getByText(m.thread_opening_links_primary())).toBeVisible();
    await expect(links.getAllByRole('button')).toHaveLength(2);
  },
};

export const ReplaceModel: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const { ui, links, screen, save } = await edit(canvasElement);
    const input = ui.getByRole('combobox', { name: m.thread_opening_links_add() });
    await userEvent.type(input, 'Atlas');
    await userEvent.click(await screen.findByRole('option', { name: /Atlas/ }));
    await ui.findByText(m.thread_opening_links_duplicate());
    const remove = within(links.getByText('Atlas').closest('li')!).getByRole('button');
    await userEvent.click(remove);
    await expect(save).toBeEnabled();
    await userEvent.click(remove);
    await expect(save).toBeDisabled();
    await expect(submissions).toHaveLength(0);
    await userEvent.click(remove);
    await userEvent.clear(input);
    await userEvent.type(input, 'Meridian');
    const models = await screen.findAllByRole('option', { name: /Meridian/ });
    await expect(models).toHaveLength(2);
    await expect(models[0]!.textContent).not.toBe(models[1]!.textContent);
    await userEvent.click(models[1]!);
    await links.findByText('Meridian');
    await userEvent.click(save);
    await readback(ui, [id(1), id(2), id(5)]);
    const { links: updated, save: saved } = await edit(canvasElement, 'Meridian');
    await expect(saved).toBeDisabled();
    await expect(await updated.findByText('Meridian')).toBeVisible();
    await expect(updated.queryByText('Atlas')).toBeNull();
  },
};

export const RemoveOpaqueSlot: Story = {
  tags: ['interaction'],
  args: { prepareFixture: () => prepare('opaque') },
  play: async ({ canvasElement }) => {
    const { ui, links, save } = await edit(canvasElement);
    await userEvent.click(ui.getByRole('button', { name: m.subject_connections_next() }));
    await links.findAllByText(m.thread_opening_links_unavailable());
    const ninth = links.getAllByRole('listitem')[0]!;
    await expect(ninth).toHaveTextContent('9.');
    await expect(ninth.outerHTML).not.toContain(id(9));
    await expect(ninth).not.toHaveTextContent('Redirect destination');
    await userEvent.click(within(ninth).getByRole('button'));
    await userEvent.click(save);
    await readback(ui, [1, 2, 3, 4, 5, 6, 7, 8, 10].map(id));
  },
};

export const ClearOptional: Story = {
  tags: ['interaction'],
  args: { prepareFixture: () => prepare('optional') },
  play: async ({ canvasElement }) => {
    const { ui, screen, links, save } = await edit(canvasElement);
    await userEvent.click(links.getByRole('button'));
    await userEvent.click(ui.getByRole('button', { name: m.thread_edit_cancel() }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await userEvent.click(save);
    await readback(ui, []);
  },
};

export const RetryOriginal: Story = {
  tags: ['interaction'],
  args: { prepareFixture: () => prepare('uncertain') },
  play: async ({ canvasElement }) => {
    const { ui, links, save } = await edit(canvasElement);
    const button = within(links.getByText('Atlas').closest('li')!).getByRole('button');
    await userEvent.click(button);
    await userEvent.click(save);
    const retry = await ui.findByRole('button', { name: m.thread_recovery_retry_original() });
    await expect(button).toBeDisabled();
    await userEvent.click(retry);
    await readback(ui, [id(1), id(2)]);
    await expect(submissions).toHaveLength(2);
    await expect(submissions[0]?.key).toBeTruthy();
    await expect(submissions[1]).toEqual(submissions[0]);
  },
};
