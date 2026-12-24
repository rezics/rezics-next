import { openResourceDetails } from '../../support/resource-details';
import { SavedQueryConditionInput } from '../../../search/saved-query-condition-input';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { CollectionRuleEditor } from '../../../library/collection-rule-editor';
import type { RuleChoices, RulePage } from '../../../library/collection-rule-read';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Library/Collections/Collection Rule Details',
  id: 'patterns-library-collection-rule-details',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Supplied-data editor examples only. Save deliberately returns an unconfirmed outcome; reload and label search return supplied data. No live API, native, visual or integration proof is claimed.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Ready = Extract<RulePage, { state: 'ready' }>;
const choices: RuleChoices = {
  release: {
    state: 'ready',
    metadata: { types: {}, properties: {} },
    profiles: [
      {
        id: 'profile.reading',
        entryStateSet: {
          id: 'state-set.reading.v2',
          states: [
            {
              id: 'state.reading',
              labels: {
                en: 'Reading',
                de: 'Wird gelesen',
                es: 'Leyendo',
                fr: 'En lecture',
                ja: '読書中',
                ko: '읽는 중',
                'zh-Hans': '在读',
                'zh-Hant': '閱讀中',
              },
            },
            {
              id: 'state.finished',
              labels: {
                en: 'Finished',
                de: 'Abgeschlossen',
                es: 'Terminado',
                fr: 'Terminé',
                ja: '読了',
                ko: '완료',
                'zh-Hans': '已读',
                'zh-Hant': '已讀',
              },
            },
          ],
        },
      },
    ],
  },
  labels: {
    state: 'ready',
    values: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Weekend reading' }],
    next: null,
  },
};
const available: Ready = {
  state: 'ready',
  viewerId: 'supplied-viewer',
  id: 'supplied-rule',
  title: 'Reading collection',
  intent: '10000000-0000-4000-8000-000000000001',
  choices,
  rule: {
    filter: {
      and: [
        {
          owner: { state: { profileId: 'profile.reading', stateSetId: 'state-set.reading.v2', in: ['state.reading'] } },
        },
        { owner: { label: { id: '00000000-0000-4000-8000-000000000001' } } },
      ],
    },
    sort: 'id',
    revision: 7,
    collectionRevision: 9,
    releaseDigest: 'sha256:supplied-immutable-definition-release',
    sourceGeneration: '12345678901234567890',
  },
};

function SuppliedEditor({ page = available }: { page?: RulePage }) {
  return (
    <div className="w-full min-w-0 p-4 md:p-6">
      <CollectionRuleEditor
        ConditionInput={SavedQueryConditionInput}
        page={page}
        viewerId="supplied-viewer"
        collectionId={page.state === 'new' ? null : 'supplied-rule'}
        admitted={['collection.create', 'collection_rule.get', 'collection_rule.update', 'library_label.list']}
        csrfToken="supplied-csrf"
        save={async () => ({ ok: false, reason: 'unavailable' })}
        reload={async () => page}
        labels={async () => ({
          viewerId: 'supplied-viewer',
          choices: page.state === 'ready' || page.state === 'new' ? page.choices : choices,
        })}
      />
    </div>
  );
}

export const Available: Story = {
  render: () => <SuppliedEditor />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: m.library_rule_label() })).toHaveTextContent('Weekend reading');
    const basis = canvas.getByText(m.library_rule_review_saved_basis(), { selector: 'summary' });
    await userEvent.click(basis);
    const release = within(basis.closest('details')!).getByText(m.library_rule_release()).closest('div')!;
    await userEvent.click(within(release).getByTitle(m.classification_id_inspect()));
    await expect(within(release).getByText(available.rule.releaseDigest)).toBeVisible();
    await userEvent.click(basis);
    await expect(canvas.getByRole('combobox', { name: m.library_rule_profile() })).toHaveTextContent(
      m.library_rule_profile_option({ number: 1 }),
    );
  },
};

const longId = `profile.${'long-reference'.repeat(4)}`;
const longText: Ready = {
  ...available,
  choices: {
    ...choices,
    release: { ...choices.release, profiles: [{ ...choices.release.profiles[0]!, id: longId }] },
    labels: {
      state: 'ready',
      values: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Weekend reading — books to revisit with friends, notes to compare, and unfinished reading for the next long holiday 週末の読書 閱讀清單',
        },
      ],
      next: null,
    },
  },
  rule: {
    ...available.rule,
    releaseDigest: `sha256:${'abcdef0123456789'.repeat(4)}`,
    filter: {
      and: [
        { owner: { state: { profileId: longId, stateSetId: 'state-set.reading.v2', in: ['state.reading'] } } },
        { owner: { label: { id: '00000000-0000-4000-8000-000000000001' } } },
      ],
    },
  },
};
export const LongReferences: Story = { render: () => <SuppliedEditor page={longText} /> };

const mismatched: Ready = {
  ...available,
  rule: {
    ...available.rule,
    filter: {
      owner: {
        state: {
          profileId: 'profile.reading',
          stateSetId: 'state-set.reading.v1',
          in: ['state.reading', 'state.retired'],
        },
      },
    },
  },
};
function enteredStates(root: HTMLElement) {
  const input = root.querySelector<HTMLInputElement>('input[name="condition"]')!;
  return JSON.parse(input.value).owner.state.in;
}

export const RetainedStateSet: Story = {
  render: () => <SuppliedEditor page={mismatched} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.library_rule_state_set_unavailable(), { exact: false })).toBeVisible();
    await expect(enteredStates(canvasElement)).toEqual(['state.reading', 'state.retired']);
    const details = await openResourceDetails(
      canvasElement,
      `${m.catalogue_technical_details()} · ${m.library_rule_state()}`,
    );
    await expect(details.getByText('state-set.reading.v1')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(
      await canvas.findByRole('button', { name: `${m.library_subject_clear()} · ${m.library_rule_state()}` }),
    );
    await expect(enteredStates(canvasElement)).toEqual([]);
  },
};

const unavailable: Ready = {
  ...available,
  choices: {
    release: { state: 'unavailable', profiles: [] },
    labels: { state: 'unavailable', values: [], next: null },
  },
};
export const UnavailableChoices: Story = {
  render: () => <SuppliedEditor page={unavailable} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.condition_metadata_unavailable())).toBeVisible();
    await expect(
      canvas.getByText(m.library_rule_labels_unavailable(), { selector: 'fieldset p[role=status]' }),
    ).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: m.library_rule_label() })).toHaveTextContent(
      m.library_rule_unavailable_choice({ number: 1 }),
    );
    const details = await openResourceDetails(
      canvasElement,
      `${m.catalogue_technical_details()} · ${m.library_rule_label()}`,
    );
    await expect(details.getByText('00000000-0000-4000-8000-000000000001')).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const UnconfirmedSave: Story = {
  render: () => <SuppliedEditor page={mismatched} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await expect(await canvas.findByText(m.library_rule_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_reload() }));
    await expect(canvas.getByRole('combobox', { name: m.library_rule_state() })).toBeDisabled();
    await expect(enteredStates(canvasElement)).toEqual(['state.reading', 'state.retired']);
    await expect(canvas.queryByText(m.library_rule_saved())).toBeNull();
  },
};
export const NewPrivateDraft: Story = {
  render: () => (
    <SuppliedEditor page={{ state: 'new', viewerId: 'supplied-viewer', choices, intent: available.intent }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(m.library_collection_title())).toHaveAccessibleDescription(
      m.library_collection_text_input_title_help(),
    );
    await expect(canvas.getByText(m.library_rule_private())).toBeVisible();
    await expect(canvas.queryByText(available.rule.releaseDigest)).toBeNull();
  },
};
