import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Account/Settings/External identities',
  id: 'pages-account-external-identities',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (n: number) => '0199a011-0000-7000-8000-' + String(n).padStart(12, '0');
const contributions = [
  [
    'The Left Hand of Darkness',
    'The map helped me follow the journey across the ice. Which edition has the clearest legend?',
  ],
  ['Summer reading group', 'Let’s compare two translations of the opening paragraph before we choose one.'],
  [
    'What makes a reliable narrator?',
    'My vote is for the lighthouse keeper. His notebook contradicts his story three times, including the day the first boat appears.',
  ],
  ['Short stories for the train', 'The Paper Menagerie still comes to mind on my morning commute.'],
  [
    'A new edition of the field guide',
    'I found an earlier printing with a different cover and a folded map in the endpapers.',
  ],
  ['Revisiting the last chapter', 'I missed the letter on the first reading. It changes the ending for me.'],
].map(([title, text], i) => ({
  title,
  text,
  threadId: id(i + 100),
  postId: id(50 - i),
  revisionId: id(i + 200),
  createdAt: new Date(Date.UTC(2026, 9, 18 - i, 15, 45)).toISOString(),
}));

function fixture(mode: 'linked' | 'unlinked' | 'disabled' | 'empty' | 'sparse' | 'uncertain') {
  const cleanup = prepareStoryServerRequests();
  const original = globalThis.fetch;
  const root = '/v1/accounts/' + exampleAccountId + '/external-identities';
  const linkId = id(1);
  const base = root + '/' + linkId + '/contributions';
  const claimed = new Set<string>();
  let linked = mode !== 'disabled' && mode !== 'unlinked';
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== 'http://kernel.local' || !url.pathname.startsWith(root)) return original(input, init);
    const request = new Request(input, init);
    const path = url.pathname;
    if (path === root && request.method === 'GET')
      return Response.json({
        telegram: linked ? { linkId, linkedAt: '2026-11-13T15:00:00Z' } : null,
        authorizeUrl: mode === 'unlinked' ? 'https://example.invalid' : null,
      });
    if (path === base && request.method === 'GET') {
      const before = url.searchParams.get('before');
      if (mode === 'sparse' && !before) return Response.json({ items: [], next: contributions[4]!.postId });
      const items =
        mode === 'empty'
          ? []
          : contributions.filter((row) => !claimed.has(row.postId) && (!before || row.postId < before));
      return Response.json({ items: items.slice(0, 5), next: items.length > 5 ? items[4]!.postId : null });
    }
    if (path === root + '/' + linkId && request.method === 'DELETE') {
      linked = false;
      return Response.json({ linked: false });
    }
    const post = contributions.find((row) => path === base + '/' + row.postId + '/claim');
    if (post && request.method === 'POST') {
      const body = (await request.json()) as { threadId: string; revisionId: string };
      if (
        !request.headers.has('idempotency-key') ||
        body.revisionId !== post.revisionId ||
        body.threadId !== post.threadId
      )
        return Response.json({}, { status: 400 });
      claimed.add(post.postId);
      if (mode === 'uncertain') return Response.json({}, { status: 503 });
      return Response.json({ threadId: post.threadId, postId: post.postId });
    }
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    cleanup();
  };
}

function view(mode: Parameters<typeof fixture>[0]) {
  return (
    <PageStory
      prepareSessionOnEntry
      accountId={exampleAccountId}
      visitor="Signed In"
      credentialMode="session"
      path="/external-identities"
      prepareFixture={() => fixture(mode)}
    />
  );
}

export const Contributions: Story = { render: () => view('linked') };
export const SignedOut: Story = {
  render: () => <PageStory prepareSessionOnEntry visitor="Signed Out" path="/external-identities" />,
};
export const Unlinked: Story = { render: () => view('unlinked') };
export const Unavailable: Story = { render: () => view('disabled') };
export const Empty: Story = { render: () => view('empty') };
export const EarlierUnavailablePosts: Story = {
  render: () => view('sparse'),
  play: async ({ canvas }) => {
    await canvas.findByText(contributions[5]!.title!);
    await expect(canvas.queryByText(m.external_identities_empty())).toBeNull();
  },
};
export const NextPage: Story = {
  render: () => view('linked'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await canvas.findByText(contributions[5]!.title!);
    await userEvent.click(await canvas.findByRole('button', { name: m.external_identities_claim() }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await expect(dialog.getByText(contributions[5]!.text!)).toBeVisible();
  },
};
export const LostResponse: Story = {
  render: () => view('uncertain'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: m.external_identities_claim() }))[0]!);
    const dialog = within(await screen.findByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: m.external_identities_claim() }));
    await canvas.findByText(m.external_identities_unconfirmed());
    await expect(canvas.queryByText(m.external_identities_claimed())).toBeNull();
    await canvas.findByText(contributions[5]!.title!);
    await expect(canvas.queryByText(contributions[0]!.title!)).toBeNull();
  },
};
