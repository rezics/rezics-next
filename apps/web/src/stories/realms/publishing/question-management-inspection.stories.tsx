import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useState, type ComponentProps } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { QuestionManagementContent, QuestionManagementNotice } from '../../../ratings/question-management/page';
import type {
  QuestionManagementHistoryRead,
  QuestionManagementPageData,
} from '../../../ratings/question-management/types';

const realmId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702001';
const activeId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702101';
const retiredId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702102';
const page: QuestionManagementPageData = {
  viewer: { accountId: '019a1b2c-3d4e-7f00-8a00-5ab1ec702002' },
  realmId,
  directory: {
    ratingQuestions: [
      {
        id: activeId,
        realmId,
        meaning: 'Rate translation accuracy independently from enjoyment of the original work.',
        canonicalLabel: 'Translation accuracy',
        label: 'Translation accuracy',
        labelRevision: 1,
        revision: 1,
        grain: 'release',
        scale: { min: 0, max: 20, displayStep: 2 },
        lifecycle: { state: 'active', revision: 1 },
      },
    ],
    next: null,
  },
  actions: { create: { method: 'POST', href: `/v1/realms/${realmId}/rating-questions` } },
  selected: {
    question: {
      id: retiredId,
      realmId,
      meaning:
        'How clearly does the translation convey the original meaning, including wordplay and changes of register?',
      canonicalLabel: 'Translation accuracy',
      label: 'Translation clarity',
      labelRevision: 2,
      revision: 1,
      grain: 'release',
      scale: { min: 0, max: 20, displayStep: 2 },
      lifecycle: { state: 'retired', revision: 2 },
    },
    readback: `/v1/rating-questions/${retiredId}`,
    history: `/v1/rating-questions/${retiredId}/labels`,
    actions: {
      caption: { method: 'PUT', href: `/v1/rating-questions/${retiredId}/label`, expectedLabelRevision: 2 },
      lifecycle: { method: 'POST', href: `/v1/rating-questions/${retiredId}:restore`, expectedLifecycleRevision: 2 },
    },
  },
};

const activePage: QuestionManagementPageData = {
  ...page,
  directory: { ratingQuestions: page.directory.ratingQuestions, next: null },
  selected: {
    question: page.directory.ratingQuestions[0]!,
    readback: `/v1/rating-questions/${activeId}`,
    history: `/v1/rating-questions/${activeId}/labels`,
    actions: {
      caption: { method: 'PUT', href: `/v1/rating-questions/${activeId}/label`, expectedLabelRevision: 1 },
      lifecycle: {
        method: 'POST',
        href: `/v1/rating-questions/${activeId}:retire`,
        expectedLifecycleRevision: 1,
      },
    },
  },
};
const unavailablePage: QuestionManagementPageData = {
  ...page,
  actions: { create: null },
  selected: page.selected ? { ...page.selected, actions: { caption: null, lifecycle: null } } : null,
};
const captionHistory: QuestionManagementHistoryRead = {
  state: 'ready',
  questionId: retiredId,
  cursor: null,
  page: {
    labels: [
      {
        questionId: retiredId,
        labelRevision: 1,
        label: 'Translation accuracy',
        at: null,
        author: { id: '019a1b2c-3d4e-7f00-8a00-5ab1ec702003', kind: 'actor', state: 'deleted' },
      },
      {
        questionId: retiredId,
        labelRevision: 2,
        label: 'Translation clarity',
        at: '2026-11-01T12:00:00.000Z',
        author: {
          id: page.viewer.accountId,
          kind: 'actor',
          state: 'active',
          handle: 'mira',
          displayName: 'Mira Okabe',
          automated: false,
          operatorId: null,
        },
      },
    ],
    next: 'recorded caption continuation',
  },
};

const meta = {
  title: 'Realms/Publishing/Manage Rating Questions',
  id: 'ratings-realm-question-management',
  component: QuestionManagementContent,
  decorators: [
    (Story, { args }) => (
      <PatternStory
        visitor="Signed In"
        path={`/realms/${realmId}/questions${args.address.selectedQuestionId ? `?selectedQuestionId=${args.address.selectedQuestionId}` : ''}`}
      >
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Recorded closed management source and caption history values. Command callbacks are presentation-only; the native journeys are covered separately.',
      },
    },
  },
  args: {
    page,
    address: { selectedQuestionId: retiredId, cursor: null },
    onSelect: () => undefined,
    onDirectoryPage: () => undefined,
    onCreate: () => undefined,
    onCaption: () => undefined,
    onLifecycle: () => undefined,
  },
} satisfies Meta<typeof QuestionManagementContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RetiredDefinitionInspection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selected = await canvas.findByRole('heading', { name: 'Translation clarity' });
    await expect(selected).toBeVisible();
    await expect(selected).toHaveAccessibleDescription(
      `${m.home_question_release()} · ${m.realm_question_management_retired()}`,
    );
    await expect(canvas.getByRole('button', { name: m.realm_question_restore() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_question_retire() })).toBeNull();
    await expect(canvas.queryByRole('heading', { name: m.realm_question_caption_history() })).toBeNull();
    await expect(canvas.queryByText(m.realm_question_history_empty())).toBeNull();
    const directory = canvas.getByRole('region', { name: m.rwcriteria_active_questions() });
    await expect(within(directory).getByRole('button', { name: /Translation accuracy/ })).toBeVisible();
    await expect(directory.querySelector('[aria-current="page"]')).toBeNull();
    const jump = canvas.queryByRole('button', { name: m.rwcriteria_active_questions() });
    if (jump) {
      await userEvent.click(jump);
      await expect(within(directory).getByRole('heading')).toHaveFocus();
      await userEvent.tab();
      await expect(within(directory).getByRole('button', { name: m.rwcriteria_back_to_definition() })).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      await expect(selected).toHaveFocus();
    }
  },
};

export const ActiveSelection: Story = {
  args: { page: activePage, address: { selectedQuestionId: activeId, cursor: null }, history: captionHistory },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.realm_question_retire() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Translation accuracy' })).toHaveAccessibleDescription(
      `${m.home_question_release()} · ${m.realm_question_management_active()}`,
    );
    await expect(canvas.queryByRole('button', { name: m.realm_question_restore() })).toBeNull();
    await expect(canvas.getByRole('button', { name: /Translation accuracy/ })).toHaveAttribute('aria-current', 'page');
    // A late observation for the retired definition cannot supply this one's history.
    await expect(canvas.queryByRole('heading', { name: m.realm_question_caption_history() })).toBeNull();
    await expect(canvas.queryByText('Translation clarity')).toBeNull();
  },
};

export const CreationReview: Story = {
  args: { page: { ...page, selected: null }, address: { selectedQuestionId: null, cursor: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_question_create() }));
    await userEvent.click(canvas.getByLabelText(m.rw_governance_caption()));
    await userEvent.paste('Adaptation fidelity');
    await userEvent.click(canvas.getByLabelText(m.realm_question_management_meaning()));
    await userEvent.paste(
      'How closely does the adaptation follow the original ending?\n0 means a new ending. 10 means the ending is unchanged.',
    );
    const step = canvas.getByLabelText(m.rw_governance_step());
    const review = canvas.getByRole('button', { name: m.realm_question_review_definition() });
    await userEvent.clear(step);
    await userEvent.type(step, '3');
    await expect(review).toBeDisabled();
    await expect(step).toHaveAttribute('aria-invalid', 'true');
    await userEvent.clear(step);
    await userEvent.type(step, '2');
    const scores = canvas.getByRole('list', { name: m.realm_question_management_units() });
    await expect(
      within(scores)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([0, 2, 4, 6, 8, 10].map((value) => new Intl.NumberFormat(getLocale()).format(value)));
    await userEvent.click(review);
    const confirmation = within(canvas.getByRole('region', { name: m.realm_question_review_definition() }));
    await expect(confirmation.getByRole('heading', { name: 'Adaptation fidelity' })).toBeVisible();
    await expect(confirmation.getByText(realmId)).toBeVisible();
    await expect(confirmation.getByRole('link')).toHaveAttribute('href', `/${getLocale()}/realms/${realmId}`);
    await expect(confirmation.getByRole('button', { name: m.realm_question_confirm_create() })).toBeVisible();
  },
};

export const CaptionHistory: Story = {
  args: { history: captionHistory },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = within(await canvas.findByRole('region', { name: m.realm_question_caption_history() }));
    await expect(history.getByText('Translation accuracy')).toBeVisible();
    await expect(history.getByText('Mira Okabe @mira')).toBeVisible();
    await expect(history.queryByText(page.viewer.accountId)).toBeNull();
    await expect(within(history.getByRole('list')).getByText('Translation clarity')).toBeVisible();
    await expect(history.getByText(shortenIdentifier(retiredId))).toBeVisible();
    const back = canvas.getByRole('button', { name: m.rwcriteria_back_to_definition() });
    await expect(back).toHaveAccessibleDescription(/Translation clarity/);
    await userEvent.click(back);
    await expect(canvas.getByRole('heading', { name: /Translation clarity/ })).toHaveFocus();
  },
};

export const EmptyCaptionHistory: Story = {
  args: {
    history: { state: 'ready', questionId: retiredId, cursor: null, page: { labels: [], next: null } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = within(await canvas.findByRole('region', { name: m.realm_question_caption_history() }));
    await expect(history.getByText(m.realm_question_history_empty())).toBeVisible();
    await expect(history.queryByRole('list')).toBeNull();
    await expect(history.queryByRole('button')).toBeNull();
  },
};

export const LoadingCaptionHistory: Story = {
  args: { history: { state: 'loading', questionId: retiredId, cursor: null } },
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole('region', { name: m.realm_question_caption_history() });
    await expect(region).toHaveAttribute('aria-busy', 'true');
    await expect(within(region).getByText(m.home_questions_loading())).toBeVisible();
    await expect(within(region).queryByText(m.realm_question_history_empty())).toBeNull();
  },
};

function HistoryRetry(props: ComponentProps<typeof QuestionManagementContent>) {
  const [retried, setRetried] = useState(false);
  return (
    <QuestionManagementContent
      {...props}
      history={retried ? captionHistory : { state: 'unavailable', questionId: retiredId, cursor: null }}
      onRetryHistory={() => setRetried(true)}
    />
  );
}

export const UnavailableCaptionHistory: Story = {
  render: (args) => <HistoryRetry {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = within(await canvas.findByRole('region', { name: m.realm_question_caption_history() }));
    await expect(history.getByText(m.realm_question_history_unavailable())).toBeVisible();
    await expect(history.queryByText(m.realm_question_history_empty())).toBeNull();
    await userEvent.click(history.getByRole('button', { name: m.home_questions_retry() }));
    await expect(within(await history.findByRole('list')).getByText('Translation clarity')).toBeVisible();
    await expect(canvas.getByRole('heading', { name: /Translation clarity/ })).toBeVisible();
  },
};

function CaptionConflict(props: ComponentProps<typeof QuestionManagementContent>) {
  const [state, setState] = useState<'idle' | 'uncertain' | 'stale'>('idle');
  const [updated, setUpdated] = useState(false);
  const current = page.selected!;
  const refreshed = {
    ...current,
    question: { ...current.question, label: 'Clarity of the translation', labelRevision: 3 },
    actions: { ...current.actions, caption: { ...current.actions.caption!, expectedLabelRevision: 3 } },
  };
  return (
    <QuestionManagementContent
      {...props}
      page={updated ? { ...page, selected: refreshed } : page}
      commandStates={{ caption: state }}
      onCaption={() => setState('uncertain')}
      onRetryOriginal={() => {
        setUpdated(true);
        setState('stale');
      }}
    />
  );
}

export const StaleConflict: Story = {
  name: 'Retry a caption after a lost response',
  render: (args) => <CaptionConflict {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_question_caption_edit() }));
    const caption = canvas.getByLabelText(m.rw_governance_caption());
    await userEvent.clear(caption);
    await userEvent.type(caption, 'Clarity of translated dialogue');
    await userEvent.click(canvas.getByRole('button', { name: m.rw_governance_review_caption() }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_question_caption_save() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_question_retry_original() }));
    await expect(await canvas.findByLabelText(m.rw_governance_caption())).toHaveValue('Clarity of translated dialogue');
    await expect(canvas.queryByRole('button', { name: m.realm_question_caption_save() })).toBeNull();
  },
};

export const StaleHistoryCursor: Story = {
  args: { history: { state: 'stale-cursor', questionId: retiredId, cursor: 'recorded stale cursor' } },
};

export const UnavailableAdvice: Story = {
  args: { page: unavailablePage, history: captionHistory },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.rw_governance_readonly())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.realm_claim_status_back() })).toBeVisible();
    await expect(
      canvas.queryByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_publishing()}` }),
    ).toBeNull();
    for (const name of [m.realm_question_create(), m.realm_question_caption_edit(), m.realm_question_restore()]) {
      await expect(canvas.queryByRole('button', { name })).toBeNull();
    }
  },
};
export const Denied: Story = {
  render: () => <QuestionManagementNotice realmId={realmId} message={m.home_questions_denied()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.home_questions_denied())).toBeVisible();
    await expect(canvas.queryByText(page.selected!.question.label)).toBeNull();
    await expect(
      canvas.queryByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_publishing()}` }),
    ).toBeNull();
  },
};

export const CaptionReview: Story = {
  args: { page: activePage, address: { selectedQuestionId: activeId, cursor: null } },
  globals: {},
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const edit = await canvas.findByRole('button', { name: m.realm_question_caption_edit() });
    edit.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { name: m.realm_question_caption_edit() })).toHaveFocus();
    const caption = canvas.getByLabelText(m.rw_governance_caption());
    await userEvent.clear(caption);
    await userEvent.type(caption, 'A long replacement caption that stays readable at narrow widths.');
    await userEvent.click(canvas.getByRole('button', { name: m.rw_governance_review_caption() }));
    await expect(canvas.getByText('A long replacement caption that stays readable at narrow widths.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_edit() }));
    await expect(canvas.getByLabelText(m.rw_governance_caption())).toHaveValue(
      'A long replacement caption that stays readable at narrow widths.',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.rw_governance_review_caption() }));
  },
};

export const RestoreConfirmation: Story = {
  args: { page, history: captionHistory },
  globals: {},
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const restore = await canvas.findByRole('button', { name: m.realm_question_restore() });
    restore.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: m.container_lifecycle_confirm() })).toBeVisible();
  },
};

export const TerminalWindows: Story = {
  args: {
    page: { ...page, directory: { ratingQuestions: [], next: null } },
    address: { selectedQuestionId: retiredId, cursor: 'illustrative terminal directory' },
    history: {
      state: 'ready',
      questionId: retiredId,
      cursor: 'illustrative terminal history',
      page: { labels: [], next: null },
    },
    directoryTrail: { page: 2, prior: [undefined] },
    historyTrail: { page: 3, prior: [undefined, 'illustrative history two'] },
  },
};

const longQuestion = {
  ...page.directory.ratingQuestions[0]!,
  id: '019a1b2c-3d4e-7f00-8a00-5ab1ec702103',
  label: 'Continuity of terminology across editions · ' + '翻訳用語の一貫性'.repeat(12),
  meaning: 'Consider names, place names and terms shared by all editions.',
};
const alternate = {
  ...page.directory.ratingQuestions[0]!,
  id: '019a1b2c-3d4e-7f00-8a00-5ab1ec702104',
  meaning: 'Judge technical terms against the original.',
};

export const SelectedOnAnotherPage: Story = {
  args: {
    page: { ...activePage, directory: { ratingQuestions: [alternate], next: null } },
    address: { selectedQuestionId: activeId, cursor: 'second directory page' },
    directoryTrail: { page: 2, prior: [undefined] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const other = await canvas.findByRole('button', { name: /Judge technical terms/ });
    await expect(other).not.toHaveAttribute('aria-current');
    await expect(other).toHaveTextContent(shortenIdentifier(alternate.id));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_question_retire() }));
    const review = canvasElement.querySelector<HTMLElement>('#realm-question-lifecycle-heading')!;
    await expect(review).toHaveTextContent(shortenIdentifier(activeId));
    await expect(review.parentElement).toHaveTextContent(activePage.selected!.question.meaning);
    await expect(review.parentElement).not.toHaveTextContent(alternate.meaning);
  },
};

function DirectoryStory() {
  const router = useRouter();
  const search = useRouterState({ select: (state) => state.location.search as { selectedQuestionId?: string } });
  const selected = search.selectedQuestionId === activeId ? activePage.selected : null;
  const directory = { ratingQuestions: [...page.directory.ratingQuestions, alternate, longQuestion], next: null };
  const other = [alternate, longQuestion].find((item) => item.id === search.selectedQuestionId);
  const exact = other
    ? {
        question: other,
        readback: `/v1/rating-questions/${other.id}`,
        history: `/v1/rating-questions/${other.id}/labels`,
        actions: { caption: null, lifecycle: null },
      }
    : selected;
  return (
    <QuestionManagementContent
      key={exact?.question.id ?? 'directory'}
      page={{ ...page, directory, selected: exact }}
      address={{ selectedQuestionId: exact?.question.id ?? null, cursor: null }}
      onSelect={(id) =>
        void router.navigate({
          to: '/realms/$id/questions',
          params: { id: realmId },
          search: { selectedQuestionId: id },
        })
      }
      onDirectoryPage={() => undefined}
      onCreate={() => undefined}
      onCaption={() => undefined}
      onLifecycle={() => undefined}
    />
  );
}
export const DirectoryToDefinition: Story = {
  args: { address: { selectedQuestionId: null, cursor: null } },
  render: () => <DirectoryStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_publishing()}` }),
    ).toHaveAttribute('href', expect.stringContaining(`/realms/${realmId}/manage?section=publishing`));
    const rows = await canvas.findAllByRole('button', { name: /Translation accuracy/ });
    await expect(rows).toHaveLength(2);
    const row = canvas.getByRole('button', { name: /independently from enjoyment/ });
    await expect(canvas.getByRole('button', { name: /Judge technical terms/ })).toBeVisible();
    await expect(row).toHaveTextContent(shortenIdentifier(activeId));
    row.focus();
    await userEvent.keyboard('{Enter}');
    const heading = await canvas.findByRole('heading', { name: /Translation accuracy/ });
    await expect(within(heading).getByText(shortenIdentifier(activeId))).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: /Translation accuracy/ })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(canvas.getByRole('button', { name: m.realm_question_retire() })).toBeVisible();
  },
};
