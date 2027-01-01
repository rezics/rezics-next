import { fromMarkdown } from '@rezics/document';
import { realmRuleSections } from '@rezics/document/realm-rules';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { RealmAppearanceSettings } from '../../../community/realm-presentation-settings';
import type { RealmAppearanceAdapter, RealmAppearanceSnapshot } from '../../../community/realm-presentation';
import { createRealmAppearanceCallerLifetime } from '../../../community/realm-appearance-caller-lifetime';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  rulesLicence,
  type PublishedRulesRevision,
  type RulesAuthoringRead,
} from '../../../community/realm-rules-authoring/contract';
import { available, bannerImage, fixtureAdapter, imageId, revisionId } from '../appearance/presentation/fixtures';
import { PatternStory } from '../../page';
import realm from '../../../kernel/recorded/realm.json';

const reference = { postId: imageId, revisionId };
const currentBody = fromMarkdown(
  `閱讀與討論規則\n\n尊重不同的閱讀步調，並照顧其他讀者。\n\n## 標示劇透\n\nUse spoiler tags when discussing the ending.\n\n## 尊重讀者\n\n${'請尊重不同的閱讀步調，也請保護其他讀者的閱讀體驗。 Follow the exact revision and discuss ideas with care. '.repeat(250)}`,
  'text',
);
const snapshot = {
  ...available,
  presentation: { ...available.presentation, rules: reference },
  rules: {
    state: 'available' as const,
    value: {
      postId: reference.postId,
      revisionId: reference.revisionId,
      title: '閱讀與討論規則',
      summary: '尊重不同的閱讀步調，並照顧其他讀者。',
      sections: realmRuleSections(currentBody),
    },
  },
};

const exactReady = {
  kind: 'ready',
  value: {
    realm: { realmId: snapshot.realmId, head: snapshot.head },
    current: {
      state: 'available',
      reference,
      title: '閱讀與討論規則',
      authorId: realm.realm.author,
      threadId: imageId,
      mediaIds: [],
      body: currentBody,
      language: 'zh-Hant',
      licence: 'LicenseRef-rezics-terms',
      sha256: '8'.repeat(64),
      currentRevision: true,
    },
    actions: { attach: { state: 'allowed' }, create: { state: 'allowed' }, edit: { state: 'allowed' } },
  },
} satisfies RulesAuthoringRead;

const managerWithoutPost: RulesAuthoringRead = {
  kind: 'ready',
  value: {
    ...exactReady.value,
    actions: { attach: { state: 'allowed' }, create: { state: 'denied' }, edit: { state: 'allowed' } },
  },
};

function adapter(preparation: RulesAuthoringRead): RealmAppearanceAdapter {
  return {
    ...fixtureAdapter(snapshot),
    prepareRules: async () => preparation,
    publishRules: async (command) => ({
      ok: true,
      value: {
        postId: crypto.randomUUID(),
        revisionId: crypto.randomUUID(),
        title: command.title,
        authorId: realm.realm.author,
        body: command.body,
        language: null,
        licence: rulesLicence,
        sha256: '8'.repeat(64),
      },
    }),
  };
}

const settingsArgs = {
  realmId: snapshot.realmId,
  initial: { kind: 'ready' as const, snapshot },
  adapter: adapter(exactReady),
};

const meta = {
  title: 'Realms/Membership/Edit Rules',
  id: 'patterns-community-realm-rules-authoring',
  component: RealmAppearanceSettings,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The actual Realm settings page with explicit synthetic native preparation. Stories review exact pinned content, separate Content and Realm outcomes, denied publication advice, and the visit-local editor. Use phone390 and desktop1280 with the locale and theme globals; these stories do not assert native authority or visual acceptance.',
      },
    },
  },
} satisfies Meta<typeof RealmAppearanceSettings>;
export default meta;
type Story = StoryObj<typeof meta>;

const render: NonNullable<Story['render']> = (args) => (
  <PatternStory visitor="Signed In" path={`/realms/${snapshot.realmId}`}>
    <div className="mx-auto max-w-5xl p-4 sm:p-8">
      <RealmAppearanceSettings {...args} />
    </div>
  </PatternStory>
);

export const LongMultilingualTraditionalChinese: Story = {
  args: settingsArgs,
  render,
  globals: { locale: 'zh-Hant' },
};

export const LongMultilingualEnglish: Story = {
  args: settingsArgs,
  render,
  globals: { locale: 'en' },
};

export const ManagerWithoutPostPermission: Story = {
  args: { ...settingsArgs, adapter: adapter(managerWithoutPost) },
  render,
};

// Keep publication separate from the visit's adopted reference, including when both titles match.
const otherBanner = { ...bannerImage, id: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0005' };
function publicationVisit(first?: 'conflict' | 'interrupted') {
  const calls = { reads: 0, banners: [] as (string | null | undefined)[] };
  const base = adapter(exactReady);
  let candidate: PublishedRulesRevision | undefined;
  let saved: RealmAppearanceSnapshot = snapshot;
  let prepared: RulesAuthoringRead = exactReady;
  const visit: RealmAppearanceAdapter = {
    ...base,
    read: async () => {
      calls.reads++;
      return { kind: 'ready', snapshot: saved };
    },
    prepareRules: async () => prepared,
    publishRules: async (command, token) => {
      const result = await base.publishRules!(command, token);
      if (result.ok) candidate = result.value;
      return result;
    },
    select: async (choice) => {
      if (choice.kind !== 'rules') return base.select(choice);
      if (!candidate || choice.postId !== candidate.postId || choice.revisionId !== candidate.revisionId)
        return { kind: 'unavailable' };
      return {
        kind: 'rules',
        rules: {
          postId: candidate.postId,
          revisionId: candidate.revisionId,
          title: candidate.title ?? '',
          summary: '',
          sections: realmRuleSections(candidate.body),
        },
      };
    },
    change: async (command) => {
      calls.banners.push(command.presentation.bannerMediaId);
      if (first === 'conflict' && calls.banners.length === 1) {
        saved = {
          ...saved,
          head: crypto.randomUUID(),
          banner: { state: 'available', value: otherBanner },
          presentation: { ...saved.presentation, bannerMediaId: otherBanner.id },
        };
        prepared = {
          kind: 'ready',
          value: { ...exactReady.value, realm: { realmId: saved.realmId, head: saved.head } },
        };
        return { kind: 'conflict' };
      }
      const reference = command.presentation.rules;
      if (command.head !== saved.head) return { kind: 'conflict' };
      if (!candidate || !reference) return base.change(command);
      const selection = await visit.select({ kind: 'rules', realmId: command.realmId, ...reference });
      if (selection.kind !== 'rules') return { kind: 'invalid' };
      saved = {
        ...saved,
        head: crypto.randomUUID(),
        presentation: command.presentation,
        rules: { state: 'available', value: selection.rules },
      };
      prepared = {
        kind: 'ready',
        value: {
          ...exactReady.value,
          realm: { realmId: saved.realmId, head: saved.head },
          current: {
            state: 'available',
            title: candidate.title,
            authorId: candidate.authorId,
            body: candidate.body,
            language: candidate.language,
            licence: candidate.licence,
            sha256: candidate.sha256,
            reference,
            threadId: '01a1a000-0000-7000-8000-000000000020',
            currentRevision: true,
            mediaIds: [],
          },
        },
      };
      if (first === 'interrupted' && calls.banners.length === 1) return { kind: 'unavailable' };
      return { kind: 'confirmed', snapshot: saved };
    },
  };
  const lifetime = createRealmAppearanceCallerLifetime({
    realmId: snapshot.realmId,
    source: null,
    client: null,
    revision: 0,
    dataUpdateCount: 0,
    dataUpdatedAt: 0,
    subject: realm.realm.author,
    csrfToken: 'recorded-only',
    locale: getLocale(),
    ready: true,
    adapter: visit,
    valid: () => true,
  });
  return { adapter: visit, lifetime, calls };
}

export const PublicationPreview: Story = {
  name: 'Publish a rules post, then decide whether to attach it',
  args: settingsArgs,
  loaders: [async () => ({ visit: publicationVisit() })],
  render: (args, context) => render({ ...args, ...context.loaded.visit }, context),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_rules_authoring_create() }));
    await userEvent.type(view.getByLabelText(m.thread_title_label()), snapshot.rules.value.title);
    const body = await view.findByRole('textbox', { name: m.realm_appearance_rules() });
    await userEvent.type(body, snapshot.rules.value.title);
    await expect(view.getByText(m.realm_rules_report_empty())).toBeVisible();
    for (const [heading, explanation] of [
      ['Respect readers', 'Keep replies focused on the book.'],
      ['Mark spoilers', 'Keep endings out of titles.'],
      ['Mark spoilers', 'Hide spoilers in replies until Sunday.'],
    ] as const) {
      await userEvent.keyboard('{Enter}## ');
      await userEvent.paste(heading);
      await userEvent.keyboard('{Enter}');
      await userEvent.paste(explanation);
    }
    const preview = await view.findByText(m.realm_rules_report_choices({ count: 3 }));
    await userEvent.click(preview);
    await expect(await view.findByRole('list')).toHaveTextContent('3. Mark spoilers');
    await expect(view.getByRole('button', { name: m.realm_rules_authoring_publish() })).toBeDisabled();
  },
};

function attachmentReview(first: 'conflict' | 'interrupted'): Story {
  return {
    args: settingsArgs,
    loaders: [async () => ({ visit: publicationVisit(first) })],
    render: (args, context) => render({ ...args, ...context.loaded.visit }, context),
    play: async ({ canvasElement, loaded }) => {
      const view = within(canvasElement);
      const { calls } = loaded.visit as ReturnType<typeof publicationVisit>;
      await userEvent.click(await view.findByRole('button', { name: m.realm_rules_authoring_create() }));
      await userEvent.type(view.getByLabelText(m.thread_title_label()), 'Rules for today');
      await userEvent.type(
        await view.findByRole('textbox', { name: m.realm_appearance_rules() }),
        'Keep the ending out of titles.',
      );
      await userEvent.click(view.getByRole('checkbox', { name: m.realm_rules_authoring_attribution() }));
      await userEvent.click(view.getByRole('button', { name: m.realm_rules_authoring_publish() }));
      const attach = () => view.findByRole('button', { name: m.realm_rules_authoring_attach() });
      await userEvent.click(await attach());
      await view.findByRole('button', {
        name: first === 'conflict' ? m.realm_appearance_use_current() : m.realm_appearance_retry(),
      });
      await expect(calls.reads).toBe(1);
      await expect(calls.banners).toHaveLength(1);
      await expect(view.queryByRole('button', { name: m.realm_appearance_refresh() })).toBeNull();
      if (first === 'conflict') {
        await userEvent.click(await attach());
        await waitFor(() => expect(calls.banners[1]).toBe(otherBanner.id));
      } else {
        await expect(view.getByText(m.realm_appearance_uncertain())).toBeVisible();
      }
    },
  };
}
export const AttachmentConflict = attachmentReview('conflict');
export const AttachmentInterrupted = attachmentReview('interrupted');

export const VisitLocalDraftExit: Story = {
  args: settingsArgs,
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const write = await view.findByRole('button', { name: m.realm_rules_authoring_create() });
    const banner = within(view.getByRole('group', { name: m.realm_appearance_banner() }));
    await userEvent.click(banner.getByRole('button', { name: m.realm_appearance_clear() }));
    const confirm = within(view.getByRole('group', { name: m.realm_appearance_clear_confirm() }));
    await userEvent.click(confirm.getByRole('button', { name: m.realm_appearance_clear() }));
    await expect(write).toBeDisabled();
    await userEvent.click(banner.getByRole('button', { name: m.editor_undo() }));
    await expect(view.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
    await userEvent.click(write);
    await userEvent.type(view.getByLabelText(m.thread_title_label()), 'A multilingual rules update');
    await userEvent.type(
      view.getByRole('textbox', { name: m.realm_appearance_rules() }),
      '請照顧每位讀者。 Respect every reader.',
    );
    await userEvent.keyboard('{Tab}');
    await userEvent.click(view.getByRole('button', { name: m.thread_edit_cancel() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_discard() }));
    await waitFor(() => expect(view.getByRole('button', { name: m.realm_rules_authoring_create() })).toHaveFocus());
  },
};
