import * as profilePresentation from '../../../settings/ports/profile-editor-view';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useState } from 'react';
import { AccountProfileEditor } from '../../../accounts/profile-editor/editor';
import { AccountProfileView } from '../../../accounts/profile-editor/page';
import { accountProfileHref } from '../../../accounts/profile-editor/address';
import type { Failure, ProfilePage } from '../../../accounts/profile-editor/data';
import { createBrowserSettingsAmbient } from '../../../settings/adapters/ambient';
import { officialProfileRead, type ProfileValues } from '../../../settings/ports/profile-editor';
import { m } from '../../../paraglide/messages.js';
import recordedProfile from '../../../kernel/recorded/agent-page.json';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { PageStory } from '../../page';

const profile: ProfileValues = {
  accountId: '00000000-0000-7000-8000-000000000002',
  kind: 'organization',
  displayName: 'Managed organization',
  biography: 'Organization profile',
  avatar: null,
  links: [],
  publicViews: { posts: false, reviews: true, collections: false, realms: false },
  speakersListed: false,
};
function Example({ failure, confirmation = false }: { failure?: Failure; confirmation?: boolean }) {
  const [editor] = useState(() => {
    const editor = new AccountProfileEditor(
      {
        ambient: createBrowserSettingsAmbient(),
        read: async () => {
          throw new Error('No native transport in this presentation fixture');
        },
        save: async () => {
          throw new Error('No native transport in this presentation fixture');
        },
      },
      failure ? null : profile,
    );
    if (confirmation) {
      editor.edit({ displayName: 'Updated organization' });
      void editor.submit('profile');
    }
    return editor;
  });
  const page: ProfilePage = failure
    ? { state: failure }
    : { state: 'ready', viewerId: '00000000-0000-7000-8000-000000000001', profile };
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <AccountProfileView
        presentation={profilePresentation}
        accountId={profile.accountId}
        editor={editor}
        page={page}
      />
    </div>
  );
}
const meta = {
  title: 'Account/Profile/Profile Editor',
  id: 'accounts-profile-editor',
  component: Example,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Presentation fixtures for the account-specific editor. Confirmation locks the visible draft. These fixtures supply no native authority or successful write transport; integration acceptance and later Web visual review remain required.',
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Organization: Story = {};
export const Confirmation: Story = { args: { confirmation: true } };
export const Denied: Story = { args: { failure: 'denied' } };
export const Missing: Story = { args: { failure: 'missing' } };
export const Unavailable: Story = { args: { failure: 'unavailable' } };

// The private editor and follower-count routes require standard UUID variant bits.
const publishedProfile = JSON.parse(
  JSON.stringify(recordedProfile)
    .replaceAll(recordedProfile.account, '0192f3a0-6c1e-7b2a-8001-000000000002')
    .replaceAll(recordedProfile.subject, '0192f3a0-6c1e-7b2a-8002-000000000001'),
) as typeof recordedProfile;
const published = publishedProfile.reads.r1.body.accounts[0]!;
const ownerBiography = 'Only visible in the editable profile';
const privateCollection = 'Private manuscript notes';
const privateCountPath = `/v1/followCounts/subject/${publishedProfile.subject}`;
type PreviewReads = { editor: boolean[]; pages: boolean[]; personal: string[] };
let previewReads: PreviewReads | undefined;

function prepareVisitorPreview() {
  const previousFetch = globalThis.fetch;
  const reads: PreviewReads = { editor: [], pages: [], personal: [] };
  previewReads = reads;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin) return previousFetch(input, init);
    const authenticated = request.headers.has('authorization');
    if (request.method === 'GET' && url.pathname === `/v1/accounts/${published.id}/profile`) {
      reads.editor.push(authenticated);
      if (!authenticated) return Response.json({ code: 'authentication_required' }, { status: 401 });
      return Response.json(
        officialProfileRead({
          id: published.id,
          kind: 'actor',
          handle: published.handle,
          displayName: published.displayName,
          bio: ownerBiography,
          links: [],
          avatar: null,
          publicViews: { posts: true, reviews: true, collections: true, realms: false },
        }),
      );
    }
    if (request.method === 'POST' && url.pathname === '/v1/pages:read') {
      const body = (await request.json()) as { target?: { account?: string } };
      if (body.target?.account === published.handle) {
        reads.pages.push(authenticated);
        if (authenticated) {
          const read = publishedProfile.reads.r13;
          const ownerCollection = {
            ...read.body.collections[0]!,
            id: '0192f3a0-6c1e-7b2a-8003-000000009999',
            title: privateCollection,
            visibility: 'private',
          };
          return Response.json({
            ...publishedProfile,
            reads: {
              ...publishedProfile.reads,
              r13: { ...read, body: { ...read.body, collections: [ownerCollection, ...read.body.collections] } },
            },
          });
        }
        return Response.json(publishedProfile);
      }
    }
    if (
      request.method === 'GET' &&
      url.pathname === '/v1/accounts' &&
      (url.searchParams.get('ids') === published.id || url.searchParams.get('handle') === published.handle)
    )
      return Response.json({ accounts: [published], next: null });
    if (request.method === 'POST' && url.pathname === '/v1/viewerActions') {
      const body = (await request.json()) as { resources?: Array<{ id: string; type: string }> };
      if (body.resources?.some(({ id, type }) => id === published.id && type === 'access.account')) {
        reads.personal.push(url.pathname);
        if (authenticated)
          return Response.json({ resources: [{ type: 'access.account', id: published.id, viewerActions: [] }] });
      }
    }
    if (url.pathname === privateCountPath) {
      reads.personal.push(url.pathname);
      if (authenticated)
        return Response.json({
          targetType: 'subject',
          targetId: publishedProfile.subject,
          followerCount: 271,
        });
    }
    return previousFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previousFetch;
    if (previewReads === reads) previewReads = undefined;
  };
}

export const VisitorPreview: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={published.id}
      path={accountProfileHref(published.id)}
      credentialMode="session"
      prepareFixture={prepareVisitorPreview}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const triggerName = m.settings_profile_visitor_preview();
    const biography = () => canvas.getByRole('textbox', { name: m.settings_profile_biography(), exact: true });
    const trigger = await canvas.findByRole('button', { name: triggerName, exact: true });
    await expect(biography()).toHaveValue(ownerBiography);
    const reads = previewReads!;
    await expect(reads.editor).toContain(true);
    await expect(reads.pages).toEqual([]);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole('dialog', { name: triggerName, exact: true }));
    await dialog.findByRole('heading', { level: 1, name: published.displayName, exact: true });
    await expect(dialog.getByText(published.bio, { exact: true })).toBeVisible();
    await expect(dialog.getByText(m.profile_reading_signed_out(), { exact: true })).toBeVisible();
    await expect(await dialog.findByRole('heading', { name: 'Shelf 1', exact: true })).toBeVisible();
    await expect(dialog.queryByText(ownerBiography, { exact: true })).toBeNull();
    await expect(dialog.queryByText(privateCollection, { exact: true })).toBeNull();
    await expect(dialog.queryByRole('link', { name: m.library_follow_counts_heading(), exact: true })).toBeNull();
    await expect(reads.pages).toEqual([false]);
    await expect(reads.personal).toEqual([]);
    await userEvent.click(dialog.getByRole('button', { name: m.settings_profile_preview_close(), exact: true }));
    await waitFor(() => expect(body.queryByRole('dialog', { name: triggerName, exact: true })).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(biography()).toHaveValue(ownerBiography);
  },
};
