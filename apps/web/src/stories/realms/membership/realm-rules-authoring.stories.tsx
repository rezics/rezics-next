import { fromMarkdown } from '@rezics/document';
import { realmRuleSections } from '@rezics/document/realm-rules';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { RealmAppearanceSettings } from '../../../community/realm-presentation-settings';
import type { RealmAppearanceAdapter } from '../../../community/realm-presentation';
import { rulesLicence, type RulesAuthoringRead } from '../../../community/realm-rules-authoring/contract';
import { available, fixtureAdapter, imageId, revisionId } from '../appearance/presentation/fixtures';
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

const exactReady: RulesAuthoringRead = {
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
};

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
        postId: imageId,
        revisionId,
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
      view.getByRole('textbox', { name: m.thread_new_body_label() }),
      '請照顧每位讀者。 Respect every reader.',
    );
    await userEvent.keyboard('{Tab}');
    await userEvent.click(view.getByRole('button', { name: m.thread_edit_cancel() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_discard() }));
    await waitFor(() => expect(view.getByRole('button', { name: m.realm_rules_authoring_create() })).toHaveFocus());
  },
};
