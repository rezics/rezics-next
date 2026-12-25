import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { accountProfileHref } from '../../../accounts/profile-editor/address';
import { human, organization } from '../../../accounts/management/story-api';
import { officialProfileRead } from '../../../settings/ports/profile-editor';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { profileAvatarAdvice } from '../../../kernel/fake/settings-profile';
import recordedProfile from '../../../kernel/recorded/agent-page.json';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { PageStory } from '../../page';
import { selectSettingsCategory } from '../settings/category-navigation';

const meta = {
  title: 'Account/Profile/Profile Editor',
  id: 'accounts-profile-editor',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

type Scene = 'organization' | 'long' | 'limited' | 'lost' | 'withdrawn' | 'denied' | 'missing' | 'unavailable';
const biography = 'We edit the Night Train series and publish annotated reading lists every Friday.';
const changedName = 'Atlas Editions';
const renamedHandle = 'night-train-press';
type Write = { body: unknown; key: string | null };
type Traffic = { writes: Write[]; readback?: ReturnType<typeof Promise.withResolvers<void>> };
let traffic: Traffic;

// Enter the installed route and exercise the session, advice preflight, command and current readback.
function prepareEditor(scene: Scene) {
  const original = globalThis.fetch;
  const releaseRequests = prepareStoryServerRequests();
  const attempts: Write[] = [];
  const visit: Traffic = { writes: attempts };
  traffic = visit;
  const recordedAvatar = recordedProfile.reads.r1.body.accounts[0]!.avatar;
  const profile = {
    ...organization,
    displayName:
      scene === 'long' ? '北岸編集部 · ' + 'AtelierDesÉditionsIndépendantes'.repeat(12) : organization.displayName,
    handle: scene === 'limited' ? null : organization.handle,
    bio: biography,
    avatar:
      scene === 'long'
        ? {
            ...recordedAvatar,
            variants: recordedAvatar.variants.filter(
              (variant): variant is { format: 'webp'; width: number } => variant.format === 'webp',
            ),
          }
        : null,
    links: [{ label: 'Editorial calendar', url: 'https://atlas.example.org/calendar' }],
    publicViews: { posts: false, reviews: true, collections: false, realms: false },
    speakersListed: false,
  };
  const path = `/v1/accounts/${organization.id}`;
  async function recorded(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin || (url.pathname !== path && url.pathname !== path + '/profile'))
      return original(input, init);
    const request = new Request(input, init);
    if (!request.headers.has('authorization'))
      return Response.json({ code: 'authentication_required' }, { status: 401 });
    if (request.method === 'GET' && url.pathname === path + '/profile') {
      if (visit.readback && attempts.length > 0) await visit.readback.promise;
      if (scene === 'denied' || (scene === 'withdrawn' && attempts.length > 0))
        return Response.json({ code: 'forbidden' }, { status: 403 });
      if (scene === 'missing') return Response.json({ code: 'not_found' }, { status: 404 });
      if (scene === 'unavailable') return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      // A separate handle change can land between the command and its current read.
      const observation = officialProfileRead(
        scene === 'organization' && attempts.length > 0 ? { ...profile, handle: renamedHandle } : profile,
        human.id,
      );
      if (scene === 'limited') {
        observation.editing.fields.displayName.applicable = false;
        observation.editing.fields.publicViews.flags = ['posts'];
      }
      return Response.json(observation);
    }
    if (request.method !== 'PATCH' || url.pathname !== path) return original(request);
    const key = request.headers.get('idempotency-key');
    const body: unknown = await request.json();
    attempts.push({ body, key });
    if (!key || !body || typeof body !== 'object') return Response.json({ code: 'invalid' }, { status: 422 });
    if ('displayName' in body && typeof body.displayName === 'string') profile.displayName = body.displayName;
    if ('avatar' in body && body.avatar === null) profile.avatar = null;
    if ('speakersListed' in body && typeof body.speakersListed === 'boolean')
      profile.speakersListed = body.speakersListed;
    if (scene === 'lost' && attempts.length === 1)
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    return Response.json({ accountId: organization.id });
  }
  globalThis.fetch = Object.assign(recorded, { preconnect: original.preconnect });
  return () => {
    visit.readback?.resolve();
    releaseRequests();
    if (globalThis.fetch === recorded) globalThis.fetch = original;
  };
}

function editor(scene: Scene) {
  const prepareFixture = () => prepareEditor(scene);
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      path={accountProfileHref(organization.id)}
      credentialMode="session"
      prepareFixture={prepareFixture}
    />
  );
}

// The portal mounts before its opening animation and initial focus have settled.
async function openConfirmation(canvasElement: HTMLElement, name: string, cancelLabel: string) {
  const popup = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', { name });
  const dialog = within(popup);
  await waitFor(() => expect(popup).toBeVisible());
  await waitFor(() => expect(dialog.getByRole('button', { name: cancelLabel })).toHaveFocus());
  return dialog;
}

async function previewAndReview(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const name = await canvas.findByRole('textbox', { name: m.settings_profile_display_name() });
  await userEvent.clear(name);
  await userEvent.type(name, changedName);
  const disclosure = canvas.getByRole('button', { name: m.settings_profile_preview_open() });
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  disclosure.focus();
  await userEvent.keyboard('{Enter}');
  const region = await canvas.findByRole('region', { name: m.settings_profile_preview_heading() });
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await expect(disclosure).toHaveAttribute('aria-controls', region.id);
  const preview = within(region);
  await expect(preview.getByText(changedName)).toBeVisible();
  await expect(preview.getByText(m.settings_profile_preview_draft())).toBeVisible();
  const save = canvas.getByRole('button', { name: m.settings_profile_save() });
  save.focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await openConfirmation(canvasElement, m.account_profile_confirm_title(), m.account_profile_cancel());
  const inspect = dialog.getByRole('button', { name: (label) => label.startsWith(m.resource_id_inspect()) });
  await userEvent.click(inspect);
  await expect(dialog.getByText(organization.id)).toBeVisible();
  await userEvent.click(inspect);
  dialog.getByRole('button', { name: m.account_profile_cancel() }).focus();
  await expect(dialog.getByText(organization.displayName)).toBeVisible();
  await expect(dialog.getByText(changedName)).toBeVisible();
  await expect(dialog.queryByText(biography)).toBeNull();
  await expect(traffic.writes).toHaveLength(0);
  return dialog;
}

export const Organization: Story = {
  render: editor('organization'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole('link', { name: '@atlas-editors' });
    await expect(target).toHaveAttribute('href', `/${getLocale()}/@atlas-editors`);
    await expect(target).toHaveAttribute('target', '_blank');
    await expect(canvas.queryByRole('button', { name: m.settings_profile_visitor_preview() })).toBeNull();
    const back = canvas.getByRole('link', { name: m.managed_options() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/settings?managedAccount=${organization.id}#account`);
    const dialog = await previewAndReview(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.account_profile_cancel() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.settings_profile_save() })).toHaveFocus());
    await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
    await expect(canvas.getByRole('link', { name: '@atlas-editors' })).toHaveAttribute(
      'href',
      `/${getLocale()}/@atlas-editors`,
    );
    back.focus();
    await userEvent.keyboard('{Enter}');
    const leave = await openConfirmation(canvasElement, m.settings_profile_leave_title(), m.settings_profile_stay());
    await userEvent.click(leave.getByRole('button', { name: m.settings_profile_stay() }));
    await waitFor(() => expect(back).toHaveFocus());
    await expect(canvas.getByRole('textbox', { name: m.settings_profile_display_name() })).toHaveValue(changedName);
    await userEvent.click(canvas.getByRole('button', { name: m.settings_profile_save() }));
    const readback = Promise.withResolvers<void>();
    traffic.readback = readback;
    try {
      const review = await openConfirmation(
        canvasElement,
        m.account_profile_confirm_title(),
        m.account_profile_cancel(),
      );
      await userEvent.click(review.getByRole('button', { name: m.account_profile_confirm() }));
      const profile = within(await canvas.findByRole('region', { name: m.settings_profile_heading() }));
      await expect(await profile.findByText(m.settings_profile_confirming())).toBeVisible();
      await expect(canvas.getByRole('progressbar', { name: m.route_loading_page() })).toBeVisible();
      await expect(profile.getByRole('textbox', { name: m.settings_profile_display_name() })).toHaveValue(changedName);
      await expect(canvas.queryByText(m.settings_saved())).toBeNull();
      await expect(canvas.queryByText('@atlas-editors')).toBeNull();
      await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
    } finally {
      readback.resolve();
    }
    await expect(await canvas.findByText(m.settings_saved())).toBeVisible();
    await waitFor(() => expect(canvas.queryByRole('progressbar', { name: m.route_loading_page() })).toBeNull());
    await expect(traffic.writes.map(({ body }) => body)).toEqual([{ displayName: changedName }]);
    const profileSection = canvas.getByRole('region', { name: m.settings_profile_heading() });
    const savedName = (name: string) => name.startsWith(m.rwprofileview_open()) && name.endsWith(`@${renamedHandle}`);
    const open = await within(profileSection).findByRole('link', { name: savedName });
    await expect(open).toHaveAttribute('href', `/${getLocale()}/@${renamedHandle}`);
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(canvas.queryByText('@atlas-editors')).toBeNull();
    profileSection.focus();
    await userEvent.tab();
    await expect(open).toHaveFocus();
    const jump = canvas.getByRole('link', { name: m.settings_public_activity_heading() });
    jump.focus();
    await userEvent.keyboard('{Enter}');
    const section = canvas.getByRole('region', { name: m.settings_public_activity_heading() });
    await waitFor(() => expect(section).toHaveFocus());
    const controls = within(section);
    const speakers = controls.getByRole('switch', { name: m.settings_public_speakers() });
    await expect(speakers).not.toBeChecked();
    await userEvent.click(speakers);
    await expect(speakers).toBeChecked();
    await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
    await userEvent.click(controls.getByRole('button', { name: m.settings_profile_save_activity() }));
    const activity = await openConfirmation(
      canvasElement,
      m.account_profile_confirm_title(),
      m.account_profile_cancel(),
    );
    await expect(activity.getByText(m.settings_public_speakers())).toBeVisible();
    await expect(activity.getByText(m.rw_identity_show())).toBeVisible();
    await expect(activity.queryByText(m.settings_profile_display_name())).toBeNull();
    await userEvent.click(activity.getByRole('button', { name: m.account_profile_confirm() }));
    const choices = within(await canvas.findByRole('region', { name: m.settings_public_activity_heading() }));
    await expect(await choices.findByText(m.settings_saved())).toBeVisible();
    await expect(await choices.findByRole('link', { name: savedName })).toHaveAttribute(
      'href',
      `/${getLocale()}/@${renamedHandle}`,
    );
    await expect(canvas.getAllByRole('link', { name: savedName })).toHaveLength(1);
    await expect(traffic.writes.map(({ body }) => body)).toEqual([
      { displayName: changedName },
      { speakersListed: true },
    ]);
  },
};
export const Confirmation: Story = {
  render: editor('organization'),
  play: async ({ canvasElement }) => {
    await previewAndReview(canvasElement);
  },
};

export const OriginalSave: Story = {
  render: editor('lost'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await previewAndReview(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.account_profile_confirm() }));
    const original = await canvas.findByText(m.rw_identity_original());
    await expect(canvas.queryByText('@atlas-editors')).toBeNull();
    await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
    const name = await canvas.findByRole('textbox', { name: m.settings_profile_display_name() });
    await userEvent.clear(name);
    await userEvent.type(name, 'Later revision');
    await userEvent.click(original);
    await waitFor(() => expect(within(original.closest('details')!).getByText(changedName)).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: m.settings_profile_retry_save() }));
    await canvas.findByText(m.settings_profile_review_needed());
    await expect(traffic.writes).toHaveLength(2);
    await expect(traffic.writes[0]?.key).toBeTruthy();
    await expect(traffic.writes[1]).toEqual(traffic.writes[0]);
    await expect(name).toHaveValue('Later revision');
    await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
  },
};

export const AccessWithdrawn: Story = {
  render: editor('withdrawn'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await previewAndReview(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.account_profile_confirm() }));
    await canvas.findByText(m.account_profile_denied());
    await expect(await canvas.findByText(m.settings_profile_acknowledged_stale())).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: m.settings_profile_display_name() })).toBeNull();
    await expect(canvas.queryByText(changedName)).toBeNull();
    await expect(canvas.queryByText(m.rw_identity_original())).toBeNull();
    await expect(canvas.queryByText('@atlas-editors')).toBeNull();
    await expect(canvas.queryByText(m.rwprofileview_open())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.settings_profile_retry_save() })).toBeNull();
    await expect(traffic.writes).toHaveLength(1);
  },
};

export const Limited: Story = {
  render: editor('limited'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.managed_handleless());
    await expect(canvas.getByRole('textbox', { name: m.settings_profile_display_name() })).toBeDisabled();
    await expect(canvas.getByRole('textbox', { name: m.settings_profile_biography() })).toBeEnabled();
    const reviews = canvas.getByRole('switch', { name: m.settings_public_reviews() });
    const posts = canvas.getByRole('switch', { name: m.settings_public_posts() });
    await expect(reviews).toHaveAttribute('data-disabled');
    await expect(posts).not.toHaveAttribute('data-disabled');
    posts.focus();
    await userEvent.keyboard(' ');
    await expect(posts).toHaveAttribute('aria-checked', 'true');
    await expect(reviews).toHaveAttribute('aria-checked', 'true');
    await expect(traffic.writes).toHaveLength(0);
    await expect(canvas.queryByRole('link', { name: '@atlas-editors' })).toBeNull();
  },
};

export const LongIdentity: Story = {
  render: editor('long'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: /AtelierDesÉditionsIndépendantes/ });
    const article = heading.closest('article')!;
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    await expect(canvas.queryByRole('button', { name: m.settings_profile_choose_avatar() })).toBeNull();
    const remove = canvas.getByRole('button', { name: m.settings_profile_remove_avatar() });
    remove.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: m.rm_edit_undo() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(remove).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.settings_profile_save() })).toBeDisabled();
    await expect(traffic.writes).toHaveLength(0);
  },
};

function refusal(scene: 'denied' | 'missing' | 'unavailable', label: () => string): Story {
  return {
    render: editor(scene),
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await expect(await canvas.findByText(label())).toBeVisible();
      await expect(canvas.queryByRole('textbox', { name: m.settings_profile_display_name() })).toBeNull();
      await expect(canvas.queryByRole('switch', { name: m.settings_public_posts() })).toBeNull();
      await expect(canvas.queryByText(organization.displayName)).toBeNull();
      await expect(canvas.getByRole('button', { name: m.settings_profile_reload_current() })).toBeEnabled();
      await expect(traffic.writes).toHaveLength(0);
    },
  };
}
export const Denied = refusal('denied', m.account_profile_denied);
export const Missing = refusal('missing', m.account_profile_missing);
export const Unavailable = refusal('unavailable', m.account_profile_unavailable);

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
  const currentPage = structuredClone(publishedProfile);
  const currentAccount = currentPage.reads.r1.body.accounts[0]!;
  const previousFetch = globalThis.fetch;
  const reads: PreviewReads = { editor: [], pages: [], personal: [] };
  previewReads = reads;
  async function recorded(...[input, init]: Parameters<typeof fetch>) {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previousFetch(input, init);
    const request = new Request(input, init);
    const authenticated = request.headers.has('authorization');
    if (request.method === 'GET' && url.pathname === '/v1/media/avatar-upload-advice' && !url.search && authenticated) {
      return Response.json(profileAvatarAdvice(published.id, ['upload']));
    }
    if (request.method === 'PATCH' && url.pathname === `/v1/accounts/${published.id}`) {
      if (!authenticated) return Response.json({ code: 'authentication_required' }, { status: 401 });
      const patch = await request.json();
      if (typeof patch.displayName !== 'string' || Object.keys(patch).length !== 1)
        return Response.json({ code: 'invalid_patch' }, { status: 400 });
      currentAccount.displayName = patch.displayName;
      return Response.json({ accountId: published.id });
    }
    if (request.method === 'GET' && url.pathname === `/v1/accounts/${published.id}/profile`) {
      reads.editor.push(authenticated);
      if (!authenticated) return Response.json({ code: 'authentication_required' }, { status: 401 });
      return Response.json(
        officialProfileRead({
          id: published.id,
          kind: 'actor',
          handle: published.handle,
          displayName: currentAccount.displayName,
          bio: ownerBiography,
          links: [],
          avatar: null,
          publicViews: { posts: true, reviews: true, collections: true, realms: false },
        }),
      );
    }
    if (request.method === 'POST' && url.pathname === '/v1/pages:read') {
      const body: unknown = await request.clone().json();
      if (
        body &&
        typeof body === 'object' &&
        'target' in body &&
        body.target &&
        typeof body.target === 'object' &&
        'account' in body.target &&
        body.target.account === published.handle
      ) {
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
        return Response.json(currentPage);
      }
    }
    if (
      request.method === 'GET' &&
      url.pathname === '/v1/accounts' &&
      (url.searchParams.get('ids') === published.id || url.searchParams.get('handle') === published.handle)
    )
      return Response.json({ accounts: [currentAccount], next: null });
    if (request.method === 'POST' && url.pathname === '/v1/viewerActions') {
      const body: unknown = await request.clone().json();
      if (
        body &&
        typeof body === 'object' &&
        'resources' in body &&
        Array.isArray(body.resources) &&
        body.resources.some(
          (entry: unknown) =>
            entry &&
            typeof entry === 'object' &&
            'id' in entry &&
            entry.id === published.id &&
            'type' in entry &&
            entry.type === 'access.account',
        )
      ) {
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
    return previousFetch(request);
  }
  globalThis.fetch = Object.assign(recorded, { preconnect: previousFetch.preconnect });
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
    const biography = () => canvas.getByRole('textbox', { name: m.settings_profile_biography() });
    const trigger = await canvas.findByRole('button', { name: triggerName });
    await expect(biography()).toHaveValue(ownerBiography);
    const reads = previewReads!;
    await expect(reads.editor).toContain(true);
    await expect(reads.pages).toEqual([]);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole('dialog', { name: triggerName }));
    await dialog.findByRole('heading', { level: 1, name: published.displayName });
    await expect(dialog.getByText(published.bio, { exact: true })).toBeVisible();
    await expect(dialog.getByText(m.profile_reading_signed_out(), { exact: true })).toBeVisible();
    await expect(await dialog.findByRole('heading', { name: 'Shelf 1' })).toBeVisible();
    await expect(dialog.queryByText(ownerBiography, { exact: true })).toBeNull();
    await expect(dialog.queryByText(privateCollection, { exact: true })).toBeNull();
    await expect(dialog.queryByRole('link', { name: m.library_follow_counts_heading() })).toBeNull();
    await expect(reads.pages).toEqual([false]);
    await expect(reads.personal).toEqual([]);
    await userEvent.click(dialog.getByRole('button', { name: m.settings_profile_preview_close() }));
    await waitFor(() => expect(body.queryByRole('dialog', { name: triggerName })).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(biography()).toHaveValue(ownerBiography);
  },
};

export const SettingsVisitorPreview: Story = {
  play: async (context) => {
    await VisitorPreview.play!(context);
    const view = within(context.canvasElement);
    const name = view.getByRole('textbox', { name: m.settings_profile_display_name() });
    const updated = 'Haruka Lane';
    await userEvent.clear(name);
    await userEvent.type(name, updated);
    await userEvent.click(view.getByRole('button', { name: m.settings_profile_save() }));
    await view.findByText(m.settings_saved());
    const trigger = await view.findByRole('button', { name: m.settings_profile_visitor_preview() });
    await userEvent.click(trigger);
    const body = within(context.canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole('dialog', { name: m.settings_profile_visitor_preview() }));
    await dialog.findByRole('heading', { level: 1, name: updated });
    await expect(previewReads?.pages).toEqual([false, false]);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(name).toHaveValue(updated);
    const activity = await selectSettingsCategory(
      context.canvasElement,
      m.settings_public_activity_heading(),
      'keyboard',
    );
    const activityTrigger = await activity.findByRole('button', { name: m.settings_profile_visitor_preview() });
    activityTrigger.focus();
    await userEvent.keyboard('{Enter}');
    const preview = within(await body.findByRole('dialog', { name: m.settings_profile_visitor_preview() }));
    await preview.findByRole('heading', { level: 1, name: updated });
    window.history.back();
    await waitFor(() => expect(name).toBeVisible());
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await expect(activityTrigger).not.toBeInTheDocument();
    await expect(name).toHaveValue(updated);
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={published.id}
      path="/settings#profile"
      credentialMode="session"
      prepareFixture={prepareVisitorPreview}
    />
  ),
};
