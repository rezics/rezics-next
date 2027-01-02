import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { copyFixture } from './review-copy';
import { reviewCopyLabels } from '../../../ratings/own-votes/review-copy-labels';
import { QUESTION } from '../../../ratings/question-ids';
import { createContext, useContext, useMemo, useRef, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { OwnVoteEntry, OwnVotesPage } from '../../../ratings/own-votes/types';
import type { OwnVotesReturnOutcome } from '../../../ratings/own-votes/return';
import { getLocale, locales, setLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PersonalQuestionsPage, type PersonalPort } from '../../../ratings/personal-questions/page';
import { personalViewer, personalDestination, privateRatingsFixture } from './personal-ratings';
import { OwnVotesWorkspace } from '../../../ratings/own-votes/page';
import type { OwnVoteIntent } from '../../../ratings/own-votes/intent';
import type { OwnVoteReadback } from '../../../ratings/own-votes/readback';
import { Button } from '@rezics/ui/shadcn/button';

type Mode =
  | 'personal'
  | 'personal-embedded'
  | 'personal-uncertain'
  | 'release'
  | 'translation'
  | 'copy'
  | 'copy-changed'
  | 'separate'
  | 'indistinguishable'
  | 'rich'
  | 'similar'
  | 'similar-read-only'
  | 'uncertain-current'
  | 'uncertain-audience'
  | 'ready'
  | 'empty'
  | 'sparse'
  | 'retired'
  | 'stale-answers'
  | 'merged'
  | 'uncertain'
  | 'denied'
  | 'long'
  | 'read-only'
  | 'advice-replaced'
  | 'dependency'
  | 'return-refreshing'
  | 'return-failed'
  | 'return-found'
  | 'return-missing'
  | 'previous';
type Fixture = { personal?: PersonalPort; mode: Mode; locale: (typeof locales)[number] };
const FixtureContext = createContext<Fixture>({ mode: 'ready', locale: 'en' });
const Root = createRootRoute({ component: Outlet });
const Ratings = createRoute({ getParentRoute: () => Root, path: '/library/ratings', component: StoryScreen });
const Subject = createRoute({
  getParentRoute: () => Root,
  path: '/subjects/$id/$slug',
  component: () => <p>Subject reader</p>,
});
const Questions = createRoute({
  getParentRoute: () => Root,
  path: '/library/ratings/questions',
  component: function QuestionsScreen() {
    const { personal, locale } = useContext(FixtureContext);
    return <PersonalQuestionsPage port={personal!} locale={locale} />;
  },
});
const tree = Root.addChildren([Ratings, Subject, Questions]);

const subjectId = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const targetA = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const targetB = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const questionA = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';
const questionB = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';
const questionC = 'f6f6f6f6-f6f6-46f6-86f6-f6f6f6f6f6f6';

function entry(
  targetId: string,
  questionId: string,
  actions: OwnVoteEntry['actions'] = {
    state: 'editable',
    put: `/v1/subjects/${targetId}/ratings/${questionId}/vote`,
    clear: `/v1/subjects/${targetId}/ratings/${questionId}/vote`,
    readback: `/v1/subjects/${targetId}/ratings/${questionId}/vote`,
  },
): OwnVoteEntry {
  return {
    targetId,
    questionId,
    subject: {
      id: actions.state === 'unavailable' && actions.reason === 'merged_source' ? subjectId : targetId,
      type: 'work',
      types: ['work'],
      label: { value: 'Kokoro', language: 'en' },
      creativeWork: true,
      cover: null,
    },
    subjectHref: `/v1/subjects/${targetId}`,
    question: {
      id: questionId,
      revision: 1,
      label: 'How much does this work stay with you?',
      grain: 'work',
      scale: { min: 0, max: 20, displayStep: 2 },
    },
    own: { audience: 'private', units: 0, revision: 4, at: '2026-10-01T10:00:00.000Z' },
    actions,
  };
}

const circle = '019a1b2c-3d4e-7f00-8a00-5ab1ec702001';
const guild = '019a1b2c-3d4e-7f00-8a00-5ab1ed702001';
const editionCursor = 'next-edition-window';
function release(target: string, question: string): OwnVoteEntry {
  const vote = entry(target, question);
  const web = target === targetA;
  const first = question === questionA;
  return {
    ...vote,
    subject: {
      ...vote.subject,
      type: 'bf:Instance',
      types: ['bf:Instance'],
      label: { value: 'The Lantern Ferry', language: 'en' },
      description: {
        value: web ? 'English Web serial by Ada Marsh.' : 'French pocket paperback translated by Louise Vidal.',
        language: 'en',
      },
    },
    realmTitle: first ? 'Harbour readers' : 'Ferry translators',
    question: {
      id: question,
      revision: 1,
      grain: 'release',
      scale: { min: 0, max: 4, displayStep: 1 },
      realmId: first ? circle : guild,
      label: 'Translation quality',
      canonicalLabel: 'Translation quality',
      labelRevision: 1,
      meaning: 'Does the dialogue preserve the original tone?',
      lifecycle: { state: 'active', revision: 1 },
    },
  };
}

function fixture(mode: Mode, cursor: string | null = null): OwnVotesPage {
  if (mode === 'copy' || mode === 'copy-changed') {
    const source = fixture('translation');
    return {
      ...source,
      votes: cursor ? source.votes.slice(2) : source.votes.slice(0, 2),
      next: cursor ? null : editionCursor,
    };
  }
  if (mode === 'translation') {
    const serial = release(targetA, questionA);
    const paperback = release(targetB, questionA);
    const dialogue = release(targetB, questionB);
    for (const vote of [paperback, dialogue]) {
      vote.subject.description = {
        value:
          'The Lantern Ferry in French, translated by Louise Vidal. Revised pocket edition with a new glossary of nautical terms.',
        language: 'en',
      };
    }
    for (const vote of [serial, paperback, dialogue]) {
      const passage = vote.questionId === questionA ? 'letters from the captain' : 'conversations on the pier';
      vote.question.meaning = `How well does the translation preserve the tone of the ${passage} in the closing chapters?`;
    }
    serial.own.units = 4;
    paperback.own.units = 2;
    return { viewer: { accountId: subjectId }, votes: [serial, paperback, dialogue], next: null };
  }
  if (mode === 'release')
    return {
      viewer: { accountId: subjectId },
      votes: [release(targetA, questionA), release(targetB, questionA), release(targetB, questionB)],
      next: null,
    };
  if (mode === 'separate')
    return {
      viewer: { accountId: subjectId },
      votes: [cursor ? release(targetB, questionB) : release(targetA, questionA)],
      next: cursor ? null : editionCursor,
    };
  if (mode === 'indistinguishable') {
    const first = release(targetA, questionA);
    const second = release(targetB, questionB);
    for (const vote of [first, second]) {
      delete vote.subject.description;
      vote.realmTitle = 'Harbour readers';
    }
    second.question.lifecycle = { state: 'retired', revision: 2 };
    if (second.actions.state === 'editable')
      second.actions = {
        state: 'retired',
        reason: 'question_retired',
        clear: second.actions.clear,
        readback: second.actions.readback,
      };
    return { viewer: { accountId: subjectId }, votes: [first, second], next: null };
  }
  const editableA = entry(targetA, questionA);
  if (mode === 'similar' || mode === 'similar-read-only') {
    const common = {
      ...editableA.question,
      realmId: circle,
      canonicalLabel: editableA.question.label,
      labelRevision: 1,
      lifecycle: { state: 'active' as const, revision: 1 },
      meaning: 'Consider the scenes you remember a month later.',
    };
    editableA.question = common;
    const other = entry(targetA, questionB);
    other.question = {
      ...common,
      id: questionB,
      meaning: 'Consider how much the final chapter changed your view of the book.',
    };
    other.own.units = 14;
    const differentBook = entry(targetB, questionA);
    differentBook.question = common;
    differentBook.subject.label = { value: 'Snow Country', language: 'en' };
    const path = `/v1/subjects/${targetA}/ratings/${questionC}/vote`;
    const retired = entry(targetA, questionC, {
      state: 'retired',
      reason: 'question_retired',
      clear: path,
      readback: path,
    });
    retired.question = {
      ...common,
      id: questionC,
      meaning: 'Rate how often you still think about the narrator.',
      lifecycle: { state: 'retired', revision: 2 },
      scale: { min: 0, max: 4, displayStep: 1 },
    };
    retired.own.units = 3;
    const votes = [editableA, differentBook, other, retired];
    for (const vote of votes) vote.realmTitle = 'Harbour readers';
    if (mode === 'similar-read-only')
      for (const vote of votes) vote.actions = { state: 'unavailable', reason: 'read_only' };
    return {
      viewer: { accountId: subjectId },
      votes,
      next: null,
    };
  }
  if (mode.startsWith('personal')) {
    const overall = entry(personalDestination, QUESTION);
    overall.question = { ...overall.question, label: 'Overall rating', scale: { min: 0, max: 20, displayStep: 1 } };
    overall.own.units = 17;
    return { viewer: personalViewer, votes: mode === 'personal-embedded' ? [] : [overall], next: null };
  }
  if (mode === 'rich') {
    const standard = entry(targetA, QUESTION);
    standard.question = { ...standard.question, label: 'Overall rating', scale: { min: 0, max: 20, displayStep: 1 } };
    standard.own = { ...standard.own, units: 17 };
    const narration = entry(targetA, questionB);
    narration.question = {
      ...narration.question,
      label: 'How distinct are the two narrators in this work?',
      scale: { min: 0, max: 4, displayStep: 1 },
    };
    narration.own = { ...narration.own, units: 4 };
    const pending = entry(targetB, questionA, { state: 'unavailable', reason: 'identity_pending' });
    pending.subject = { ...pending.subject, id: targetB, label: { value: 'The Tale of Genji', language: 'en' } };
    pending.own = { ...pending.own, units: 18 };
    const retired = entry(targetB, questionC, {
      state: 'retired',
      reason: 'question_retired',
      clear: `/v1/subjects/${targetB}/ratings/${questionC}/vote`,
      readback: `/v1/subjects/${targetB}/ratings/${questionC}/vote`,
    });
    retired.subject = pending.subject;
    retired.question = {
      ...retired.question,
      label: 'How convincing is the ending of this work?',
      scale: { min: 1, max: 5, displayStep: 1 },
    };
    retired.own = { ...retired.own, units: 3 };
    return {
      viewer: { accountId: subjectId },
      votes: [standard, pending, narration, retired],
      next: 'sealed-continuation',
    };
  }
  if (mode === 'empty') return { viewer: { accountId: subjectId }, votes: [], next: null };
  if (mode === 'sparse' && !cursor) return { viewer: { accountId: subjectId }, votes: [], next: 'sealed-continuation' };
  if (mode === 'retired')
    return {
      viewer: { accountId: subjectId },
      votes: [
        entry(targetA, questionA, {
          state: 'retired',
          reason: 'question_retired',
          clear: editableA.actions.state === 'editable' ? editableA.actions.clear : '',
          readback: editableA.actions.state === 'editable' ? editableA.actions.readback : '',
        }),
      ],
      next: null,
    };
  if (mode === 'read-only' || mode === 'long') {
    const vote = entry(targetA, questionA, { state: 'unavailable', reason: 'read_only' });
    if (mode === 'long')
      vote.question.label =
        'Welche Bedeutung hat dieses Werk für dich, wenn du seine lange Geschichte, die einzelnen Veröffentlichungen und die Unterschiede zwischen den Fassungen berücksichtigst?';
    return { viewer: { accountId: subjectId }, votes: [vote], next: null };
  }
  if (mode === 'merged')
    return {
      viewer: { accountId: subjectId },
      votes: [targetA, targetB].map((target): OwnVoteEntry => {
        const vote = release(target, questionA);
        return {
          ...vote,
          subject: {
            ...vote.subject,
            id: subjectId,
            description: { value: 'Current catalogue description', language: 'en' },
          },
          subjectHref: '/v1/subjects/' + subjectId,
          actions: { state: 'unavailable', reason: 'merged_source' },
        };
      }),
      next: null,
    };

  const other = entry(targetB, questionB);
  other.subject.label = { value: 'Snow Country', language: 'en' };
  other.question.label = 'Would you read this work again?';
  other.own.units = 16;
  other.own.audience = 'public';
  return {
    viewer: { accountId: subjectId },
    votes: [mode === 'return-missing' ? { ...entry(targetA, questionB), question: other.question } : editableA, other],
    next: null,
  };
}

function StoryScreen() {
  const { mode, locale } = useContext(FixtureContext);
  const [page, setPage] = useState(() => fixture(mode));
  const [copyPages, setCopyPages] = useState(() =>
    mode === 'copy' || mode === 'copy-changed' ? [fixture(mode), fixture(mode, editionCursor)] : null,
  );
  const copy = useMemo(
    () => copyPages && copyFixture(fixture('translation'), copyPages, locale, mode === 'copy-changed'),
    [copyPages, locale, mode],
  );
  const [cursor, setCursor] = useState(mode === 'previous' ? 'sealed-current-cursor' : null);
  const [failed, setFailed] = useState(mode === 'dependency' || mode === 'return-failed');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const commandCount = useRef(0);
  const execute = async ({ data }: { data: OwnVoteIntent }) => {
    commandCount.current += 1;
    if (
      mode === 'stale-answers' &&
      data.targetId === targetA &&
      data.questionId === questionA &&
      (data.method === 'DELETE' ? data.query.expectedRevision : data.body.expectedRevision) !== 5
    )
      return { kind: 'conflict' as const };
    if (
      mode === 'uncertain' ||
      ((mode === 'uncertain-current' || mode === 'uncertain-audience') && commandCount.current === 1)
    )
      return { kind: 'uncertain' as const };
    return data.method === 'DELETE'
      ? { kind: 'acknowledged' as const, readback: { kind: 'cleared' as const } }
      : {
          kind: 'acknowledged' as const,
          readback: {
            kind: 'current' as const,
            audience: data.body?.audience ?? 'private',
            units: data.body?.units ?? 0,
            revision: (data.body?.expectedRevision ?? 4) + 1,
            at: '2026-11-01T10:00:00.000Z',
          },
        };
  };
  const review = async ({ data }: { data: { intent: OwnVoteIntent; after: 'REVIEW' } }): Promise<OwnVoteReadback> =>
    mode === 'stale-answers'
      ? { kind: 'current', ...entry(targetA, questionA).own, audience: 'public', revision: 5 }
      : mode === 'uncertain'
        ? { kind: 'unavailable' }
        : mode === 'uncertain-audience'
          ? { kind: 'current', ...entry(targetA, questionA).own }
          : {
              kind: 'current',
              audience: data.intent.body?.audience ?? 'private',
              units: data.intent.body?.units ?? 0,
              revision: (data.intent.body?.expectedRevision ?? 4) + 1,
              at: '2026-11-01T10:00:00.000Z',
            };
  return (
    <>
      {mode === 'advice-replaced' ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setPage({
              ...page,
              votes: page.votes.map((vote) => ({ ...vote, actions: { state: 'unavailable', reason: 'read_only' } })),
            })
          }
        >
          Receive current read-only advice
        </Button>
      ) : null}
      <OwnVotesWorkspace
        personal={mode.startsWith('personal')}
        embedded={mode === 'personal-embedded'}
        state={
          mode === 'denied' ? 'denied' : failed ? 'unavailable' : mode === 'return-refreshing' ? 'preparing' : 'ready'
        }
        page={mode === 'denied' || failed || mode === 'return-refreshing' ? null : page}
        cursor={cursor}
        trail={
          mode === 'previous'
            ? { page: null, prior: ['sealed-prior-cursor'] }
            : cursor === null || mode === 'sparse' || mode === 'dependency'
              ? { page: 1, prior: [] }
              : { page: 2, prior: [undefined] }
        }
        {...((mode === 'sparse' ||
          mode === 'dependency' ||
          mode === 'separate' ||
          mode === 'copy' ||
          mode === 'copy-changed') && {
          onNavigate: ({ cursor: next }: { cursor: string | null }) => {
            const response = copyPages?.[next ? 1 : 0] ?? fixture(mode, next);
            // A new admitted observation of the first window after a rename.
            if (mode === 'separate' && next === null) response.votes[0]!.realmTitle = 'Harbour reviewers';
            setCursor(next);
            setPage(response);
          },
        })}
        locale={locale}
        isCurrent={() => true}
        returnPending={mode === 'return-refreshing'}
        returnOutcome={
          mode === 'return-found'
            ? { kind: 'found', pair: { targetId: targetA, questionId: questionA } }
            : mode === 'return-missing'
              ? { kind: 'missing', pair: { targetId: targetA, questionId: questionA } }
              : null
        }
        onRefresh={async () => {
          setFailed(false);
          setPage(fixture('sparse'));
        }}
        onUpdatePage={(update) => {
          setPage(update);
          if (copyPages)
            setCopyPages(
              (pages) => pages && pages.map((window, i) => (i === (cursor ? 1 : 0) ? update(window) : window)),
            );
        }}
        headingRef={headingRef}
        {...(copy && { readCopy: copy })}
        execute={execute}
        review={review}
      />
    </>
  );
}

function Story({ mode, locale = getLocale() }: { mode: Mode; locale?: (typeof locales)[number] }) {
  setLocale(locale, { reload: false });
  const fixtureValue = useMemo(
    () => ({
      mode,
      locale,
      ...(mode.startsWith('personal') && { personal: privateRatingsFixture(mode === 'personal-uncertain') }),
    }),
    [mode, locale],
  );
  const router = useMemo(
    () =>
      createRouter({
        routeTree: tree,
        history: createMemoryHistory({
          initialEntries: [mode === 'previous' ? '/library/ratings?cursor=sealed-current-cursor' : '/library/ratings'],
        }),
      }),
    [mode],
  );
  return (
    <FixtureContext.Provider value={fixtureValue}>
      <RouterProvider router={router} />
    </FixtureContext.Provider>
  );
}

const meta = {
  title: 'Library/Reading Activity/My Ratings',
  id: 'pages-library-my-ratings',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type StoryType = StoryObj<typeof meta>;

export const MyQuestions: StoryType = { render: () => <Story mode="personal" /> };
export const SparseAnswers: StoryType = {
  tags: ['!dev', 'interaction'],
  render: () => <Story mode="personal" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = m.rating_personal_title() + ' · ' + m.rating_personal_only();
    await userEvent.click(await canvas.findByRole('link', { name }));
    await userEvent.click(await canvas.findByRole('button', { name: /Setting.*picture/ }));
    await expect(await canvas.findByRole('link', { name: 'Snow Country' })).toBeVisible();
    await expect(canvas.queryByText(m.library_my_ratings_sparse())).toBeNull();
  },
};
export const EmbeddedMyQuestions: StoryType = { render: () => <Story mode="personal-embedded" /> };
export const RecoverPrivateClear: StoryType = { render: () => <Story mode="personal-uncertain" /> };
export const RecoverOriginalAfterMerge: StoryType = {
  tags: ['!dev', 'interaction'],
  render: () => <Story mode="personal-uncertain" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = m.rating_personal_title() + ' · ' + m.rating_personal_only();
    await userEvent.click(await canvas.findByRole('link', { name }));
    await userEvent.click(await canvas.findByRole('button', { name: /Characterization.*believable/ }));
    const original = (await canvas.findByText(m.rating_personal_merged())).closest('li')!;
    const source = within(original);
    await expect(canvas.getAllByRole('link', { name: 'Kokoro' })).toHaveLength(2);
    await userEvent.click(source.getByRole('button', { name: m.library_my_ratings_clear() }));
    await userEvent.click(source.getByRole('button', { name: m.action_cancel() }));
    await expect(source.getByRole('button', { name: m.library_my_ratings_clear() })).toHaveFocus();
    await userEvent.click(source.getByRole('button', { name: m.library_my_ratings_clear() }));
    await expect(source.getByText(m.rating_personal_clear_merged())).toBeVisible();
    await userEvent.click(source.getByRole('button', { name: m.library_my_ratings_confirm_clear() }));
    await expect(await source.findByText(m.subject_rating_control_current_clear())).toBeVisible();
    await expect(source.getByText(m.subject_rating_control_read_separate())).toBeVisible();
    await expect(original).toBeInTheDocument();
    await userEvent.click(await source.findByRole('button', { name: m.subject_rating_control_retry_clear() }));
    await expect(original).toBeInTheDocument();
    await userEvent.click(await source.findByRole('button', { name: m.library_my_ratings_review_original() }));
    await waitFor(() => expect(original).not.toBeInTheDocument());
    await expect(canvas.getByRole('link', { name: 'Kokoro' }).closest('li')).toHaveTextContent('8 / 10');
    await userEvent.click(canvas.getByRole('button', { name: m.rating_personal_title() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.rating_personal_retired() }));
    await userEvent.click(await canvas.findByRole('button', { name: /Characterization.*choies/ }));
    await expect(await canvas.findByText(m.rating_personal_merged())).toBeVisible();
  },
};
export const Ready: StoryType = { render: () => <Story mode="ready" /> };
export const ExportSelected: StoryType = { render: () => <Story mode="copy" /> };
export const ExportSearch: StoryType = {
  render: () => <Story mode="copy" />,
  play: async ({ canvasElement }) => {
    const labels = reviewCopyLabels(getLocale());
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: labels.start }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const search = dialog.getByRole('searchbox', { name: labels.search });
    await waitFor(() => expect(search).toBeEnabled());
    await userEvent.type(search, 'conversations');
    await expect(await dialog.findByText(/conversations on the pier/)).toBeVisible();
    await expect(search).toHaveFocus();
    await userEvent.click(dialog.getByRole('checkbox'));
    await userEvent.clear(search);
    await userEvent.type(search, 'letters from');
    await waitFor(() => expect(dialog.getAllByRole('checkbox')).toHaveLength(2));
    await expect(dialog.getByRole('button', { name: labels.preview })).toBeEnabled();
  },
};
export const ExportChanged: StoryType = { render: () => <Story mode="copy-changed" /> };
export const ReconsiderTranslation: StoryType = { render: () => <Story mode="translation" /> };
export const EditionsAndRealms: StoryType = { render: () => <Story mode="release" /> };
export const ChooseExactEditionAndRealm: StoryType = {
  tags: ['!dev', 'interaction'],
  render: () => <Story mode="translation" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const description = /Revised pocket edition.*conversations on the pier.*Ferry translators/;
    const manage = await canvas.findByRole('button', { name: m.library_my_ratings_inspect(), description });
    await userEvent.click(manage);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit(), description }));
    const score = canvas.getByRole('spinbutton', { description });
    await expect(score).toHaveValue(0);
    await userEvent.clear(score);
    await userEvent.type(score, '3');
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_save() }));
    await userEvent.click(
      await canvas.findByRole('button', { name: m.library_my_ratings_use_previous(), description }),
    );
    await expect(canvas.getByRole('spinbutton', { description })).toHaveValue(0);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_cancel() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_clear(), description }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await expect(dialog.getByText(/3 \/ 4/)).toBeVisible();
    await expect(dialog.getByText(shortenIdentifier(targetB))).toBeVisible();
    await expect(dialog.getByText(shortenIdentifier(questionB))).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.library_my_ratings_confirm_clear(), description }));
    await waitFor(() => expect(manage).not.toBeInTheDocument());
    await expect(
      canvas.getByRole('button', {
        name: m.library_my_ratings_inspect(),
        description: /English Web serial.*Harbour readers/,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', {
        name: m.library_my_ratings_inspect(),
        description: /Revised pocket edition.*letters from the captain.*Harbour readers/,
      }),
    ).toBeVisible();
  },
};
export const OneEditionPerPage: StoryType = {
  render: () => <Story mode="separate" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await canvas.findByRole('button', {
      name: m.library_my_ratings_inspect(),
      description: /English Web serial.*Harbour readers/,
    });
    await userEvent.click(first);
    await userEvent.click(
      canvas.getByRole('link', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.library_my_ratings_heading()].join(
          ' · ',
        ),
      }),
    );
    await expect(
      await canvas.findByRole('button', {
        name: m.library_my_ratings_inspect(),
        description: /French pocket paperback.*original tone.*Ferry translators/,
      }),
    ).toBeVisible();
    await expect(canvas.queryByText('Harbour readers')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_clear() })).toBeNull();
    await userEvent.click(
      canvas.getByRole('link', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.library_my_ratings_heading()].join(
          ' · ',
        ),
      }),
    );
    const renamed = await canvas.findByRole('button', {
      name: m.library_my_ratings_inspect(),
      description: /English Web serial.*Harbour reviewers/,
    });
    await userEvent.click(renamed);
    await expect(
      canvas.getByRole('button', {
        name: m.library_my_ratings_clear(),
        description: /English Web serial.*Harbour reviewers/,
      }),
    ).toBeVisible();
    await expect(canvas.queryByText('Harbour readers')).toBeNull();
    await expect(canvas.queryByText('Ferry translators')).toBeNull();
  },
};
export const IndistinguishableProfiles: StoryType = {
  render: () => <Story mode="indistinguishable" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_my_ratings_view() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_clear() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await expect(dialog.getByText(shortenIdentifier(guild, [circle, guild]))).toBeVisible();
    await expect(dialog.getByText(shortenIdentifier(targetB))).toBeVisible();
    await expect(dialog.getByText(shortenIdentifier(questionB))).toBeVisible();
    await expect(dialog.queryByText(/French|English/)).toBeNull();
  },
};
export const SimilarQuestions: StoryType = {
  render: () => <Story mode="similar" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByRole('button', { name: m.library_my_ratings_inspect() });
    await expect(canvas.getAllByText(shortenIdentifier(questionA))).toHaveLength(1);
    await expect(canvas.getByText(shortenIdentifier(questionB))).toBeVisible();
    await expect(canvas.queryByText(shortenIdentifier(targetA))).toBeNull();
    await expect(canvas.getAllByText(/Consider the scenes/)).toHaveLength(2);
    await expect(canvas.getByText(/the final chapter/)).toBeVisible();
    await expect(canvas.getByText(m.library_my_ratings_clear_only())).toBeVisible();
  },
};

export const ReadOnlyMatchingAnswers: StoryType = {
  render: () => <Story mode="similar-read-only" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = m.library_my_ratings_view();
    const read = await canvas.findByRole('button', { name: view, description: /think about the narrator/ });
    await userEvent.click(read);
    await waitFor(() => expect(read).toHaveFocus());
    await expect(canvas.getByText(m.library_my_ratings_retired_label())).toBeVisible();
    await expect(canvas.queryByText(m.library_my_ratings_clear_only())).toBeNull();
    await expect(canvas.getByText(m.library_my_ratings_read_only())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_clear() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_inspect() })).toBeNull();
  },
};

export const InspectMatchingAnswers: StoryType = {
  tags: ['!dev', 'interaction'],
  render: () => <Story mode="similar" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const edit = await canvas.findByRole('button', {
      name: m.library_my_ratings_inspect(),
      description: /the final chapter/,
    });
    await userEvent.click(edit);
    await waitFor(() => expect(edit).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await expect(canvas.getByRole('spinbutton')).toHaveValue(14);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_cancel() }));
    const retired = canvas.getByRole('button', {
      name: m.library_my_ratings_view(),
      description: /think about the narrator/,
    });
    await userEvent.click(retired);
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_clear() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.action_cancel() })).toHaveFocus());
    await expect(dialog.getByText(/think about the narrator/)).toBeVisible();
    await expect(dialog.getByText(shortenIdentifier(questionC))).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.library_my_ratings_confirm_clear() }));
    await waitFor(() => expect(retired).not.toBeInTheDocument());
    await expect(edit).toBeInTheDocument();
    await expect(canvas.getByText(shortenIdentifier(questionA))).toBeVisible();
  },
};
export const RichInventory: StoryType = { render: () => <Story mode="rich" /> };
const requestAnotherAnswer = async (canvasElement: HTMLElement) => {
  const canvas = await inspectFirst(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
  await userEvent.clear(canvas.getByRole('spinbutton'));
  await userEvent.type(canvas.getByRole('spinbutton'), '2');
  await userEvent.click(
    within(canvasElement.querySelector<HTMLElement>(`[data-own-vote-question="${questionB}"]`)!).getByRole('button', {
      name: m.library_my_ratings_inspect(),
    }),
  );
  return { canvas, dialog: within(canvasElement.ownerDocument.body) };
};
export const UnsavedSelectionDecision: StoryType = {
  render: () => <Story mode="rich" />,
  play: async ({ canvasElement }) => {
    const { dialog } = await requestAnotherAnswer(canvasElement);
    await expect(dialog.getByRole('alertdialog')).toBeVisible();
    await expect(dialog.getByRole('button', { name: m.library_my_ratings_stay() })).toHaveFocus();
  },
};
export const SelectionStayAndDiscard: StoryType = {
  render: () => <Story mode="rich" />,
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await requestAnotherAnswer(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.library_my_ratings_stay() }));
    await expect(canvas.getByRole('spinbutton')).toHaveValue(2);
    await expect(canvas.getByRole('spinbutton')).toHaveFocus();
    await userEvent.click(canvas.getAllByRole('button', { name: m.library_my_ratings_inspect() })[0]!);
    await expect(canvas.getByRole('spinbutton')).toHaveValue(2);
    await expect(canvas.getByRole('spinbutton')).toHaveFocus();
    await expect(dialog.queryByRole('alertdialog')).toBeNull();
    await userEvent.click(
      within(canvasElement.querySelector<HTMLElement>(`[data-own-vote-question="${questionB}"]`)!).getByRole('button', {
        name: m.library_my_ratings_inspect(),
      }),
    );
    await userEvent.click(dialog.getByRole('button', { name: m.library_my_ratings_leave() }));
    const selected = canvasElement.querySelector<HTMLElement>('[data-selected]')!;
    await expect(selected).toHaveAttribute('data-own-vote-target', targetA);
    await expect(selected).toHaveAttribute('data-own-vote-question', questionB);
    await expect(within(selected).getByRole('button', { name: m.library_my_ratings_inspect() })).toHaveFocus();
    await userEvent.click(within(selected).getByRole('button', { name: m.library_my_ratings_edit() }));
    await expect(canvas.getByRole('spinbutton')).toHaveValue(4);
    await expect(canvas.getByRole('spinbutton')).toHaveAttribute('max', '4');
  },
};
export const NativeZero: StoryType = {
  render: () => <Story mode="ready" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await expect(canvas.getByRole('spinbutton')).toHaveValue(0);
    const row = canvasElement.querySelector<HTMLElement>('[data-own-vote-pair]')!;
    await expect(within(row).getByRole('button', { name: m.library_my_ratings_save() })).toBeDisabled();
    await expect(row.querySelector('[data-slot="own-vote-editor"]')).not.toBeNull();
  },
};
export const KeyboardCorrection: StoryType = {
  name: 'Correct one of two answers on the same work',
  render: () => <Story mode="rich" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    const edit = canvas.getByRole('button', { name: m.library_my_ratings_edit() });
    edit.focus();
    await userEvent.keyboard('{Enter}');
    const field = canvas.getByRole('spinbutton');
    await expect(field).toHaveFocus();
    await expect(field).toHaveValue(8.5);
    await expect(field).toHaveAttribute('step', '0.5');
    await userEvent.clear(field);
    await userEvent.keyboard('7.25{Enter}');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(canvas.getByRole('button', { name: m.library_my_ratings_save() })).toBeDisabled();
    await userEvent.clear(field);
    await userEvent.keyboard('7.5{Enter}');
    await expect(await canvas.findByText(m.library_my_ratings_saved())).toBeVisible();
    const rows = canvasElement.querySelectorAll('[data-own-vote-pair]');
    await expect(rows[0]).toHaveTextContent(new Intl.NumberFormat(getLocale()).format(7.5) + ' / 10');
    await expect(rows[2]).toHaveTextContent('4 / 4');
  },
};
export const PreviousPage: StoryType = {
  render: () => <Story mode="previous" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: m.library_my_ratings_previous() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_my_ratings_first() })).toBeVisible();
  },
};
export const Empty: StoryType = { render: () => <Story mode="empty" /> };
export const SparseContinuation: StoryType = { render: () => <Story mode="sparse" /> };
export const RetiredQuestion: StoryType = {
  render: () => <Story mode="retired" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement, m.library_my_ratings_view());
    await expect(canvas.getByText(m.library_my_ratings_retired())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_my_ratings_clear() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
  },
};
export const EditAfterVisibilityChange: StoryType = {
  render: () => <Story mode="stale-answers" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await userEvent.clear(canvas.getByRole('spinbutton'));
    await userEvent.type(canvas.getByRole('spinbutton'), '2');
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_save() }));
    await expect(
      await canvas.findByText(
        m.library_my_ratings_review_current({ value: new Intl.NumberFormat(getLocale()).format(0) }),
      ),
    ).toBeVisible();
    await expect(canvas.getByText(m.rating_conflict_notice())).toBeVisible();
    await expect(canvas.getByRole('spinbutton')).toHaveValue(2);
    await expect(canvas.getByRole('button', { name: m.library_my_ratings_save() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.subject_rating_control_retry_save() })).toBeNull();
  },
};
export const ClearAfterVisibilityChange: StoryType = {
  name: 'A public zero replaced the private rating before confirmation',
  render: () => <Story mode="stale-answers" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_clear() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await waitFor(() =>
      expect(dialog.getByText((text) => text.includes(m.library_visibility_private()))).toBeVisible(),
    );
    await userEvent.click(dialog.getByRole('button', { name: m.library_my_ratings_confirm_clear() }));
    await expect(
      await canvas.findByText(
        m.library_my_ratings_review_current({ value: new Intl.NumberFormat(getLocale()).format(0) }),
      ),
    ).toBeVisible();
    await expect(canvas.getByText(m.rating_conflict_notice())).toBeVisible();
    await expect(await canvas.findByRole('button', { name: m.library_my_ratings_clear() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_review_original() })).toBeNull();
    await expect(
      within(canvas.getByText('Kokoro').closest('li')!).getByText(m.library_visibility_public()),
    ).toBeVisible();
  },
};

export const MergedSource: StoryType = {
  render: () => <Story mode="merged" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement, m.library_my_ratings_view());
    await expect(canvas.getByText(m.library_my_ratings_merged())).toBeVisible();
    await expect(canvas.queryByText('Current catalogue description')).toBeNull();
    await expect(canvas.getAllByText(m.subject_community_merged_target())).toHaveLength(2);
    for (const target of [targetA, targetB]) {
      await expect(canvas.getByText(shortenIdentifier(target))).toBeVisible();
      await expect(canvas.queryByText(target)).toBeNull();
    }
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_original_key() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await waitFor(() => expect(dialog.getByText(targetA)).toBeVisible());
    await expect(dialog.getByText(questionA)).toBeVisible();
    await expect(dialog.queryByText(subjectId)).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_clear() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_review_original() })).toBeNull();
  },
};
export const Denied: StoryType = { render: () => <Story mode="denied" /> };
export const LongLocalizedQuestion: StoryType = {
  render: () => <Story mode="long" locale="de" />,
  play: async ({ canvasElement }) => {
    await inspectFirst(canvasElement, m.library_my_ratings_view());
  },
};
export const UncertainCommand: StoryType = {
  render: () => <Story mode="uncertain" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findAllByRole('button', { name: m.library_my_ratings_inspect() }).then((buttons) => buttons[0]!),
    );
    await userEvent.click(await canvas.findByRole('button', { name: m.library_my_ratings_edit() }));
    await userEvent.clear(await canvas.findByRole('spinbutton'));
    await userEvent.type(await canvas.findByRole('spinbutton'), '2');
    await userEvent.click(await canvas.findByRole('button', { name: m.library_my_ratings_save() }));
    await expect(await canvas.findByText(m.subject_rating_control_uncertain())).toBeVisible();
    const request = canvasElement.querySelector('[data-slot="rating-original-request"]');
    await expect(request).toHaveTextContent(m.subject_rating_control_original_save({ score: '2', max: '20' }));
    await expect(request).toHaveTextContent(m.library_visibility_private());
    await expect(await canvas.findByRole('button', { name: m.subject_rating_control_retry_save() })).toBeEnabled();
  },
};

const inspectFirst = async (canvasElement: HTMLElement, name = m.library_my_ratings_inspect()) => {
  const canvas = within(canvasElement);
  await userEvent.click((await canvas.findAllByRole('button', { name }))[0]!);
  return canvas;
};
export const ReadOnly: StoryType = {
  render: () => <Story mode="read-only" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement, m.library_my_ratings_view());
    await expect(canvas.getByText(m.library_my_ratings_read_only())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_clear() })).toBeNull();
  },
};
export const EditingBecomesReadOnly: StoryType = {
  render: () => <Story mode="advice-replaced" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await userEvent.clear(canvas.getByRole('spinbutton'));
    await userEvent.type(canvas.getByRole('spinbutton'), '2');
    await userEvent.click(canvas.getByRole('button', { name: 'Receive current read-only advice' }));
    await expect(canvas.queryByRole('spinbutton')).toBeNull();
    await inspectFirst(canvasElement, m.library_my_ratings_view());
    await expect(canvas.getByText(m.library_my_ratings_read_only())).toBeVisible();
  },
};
export const DependencyRecovery: StoryType = {
  render: () => <Story mode="dependency" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.library_my_ratings_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_retry_page() }));
    await expect(await canvas.findByText('Kokoro')).toBeVisible();
  },
};
export const ReturnRefreshing: StoryType = { render: () => <Story mode="return-refreshing" /> };
export const ReturnRefreshFailed: StoryType = { render: () => <Story mode="return-failed" /> };
export const ReturnPairFound: StoryType = {
  render: () => <Story mode="return-found" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.library_my_ratings_return_found())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
    await userEvent.click((await canvas.findAllByRole('button', { name: m.library_my_ratings_inspect() }))[0]!);
    await expect(canvas.getByRole('button', { name: m.library_my_ratings_edit() })).toBeEnabled();
  },
};
export const ReturnPairMissing: StoryType = {
  render: () => <Story mode="return-missing" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.library_my_ratings_return_missing())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_edit() })).toBeNull();
    await expect(canvas.getAllByRole('button', { name: m.library_my_ratings_inspect() })).toHaveLength(2);
  },
};

/** Matching readback remains visibly different from acknowledging the original request. */
export const UncertainMatchingCurrentRead: StoryType = {
  render: () => <Story mode="uncertain-current" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await userEvent.clear(canvas.getByRole('spinbutton'));
    await userEvent.type(canvas.getByRole('spinbutton'), '2');
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_save() }));
    await expect(await canvas.findByText(m.subject_rating_control_read_separate())).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="rating-current-answer"]')).toHaveTextContent(
      m.subject_rating_control_current_save({ score: '2', max: '20' }),
    );
    await expect(canvas.queryByText(m.library_my_ratings_saved())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_my_ratings_use_previous() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.subject_rating_control_retry_save() })).toBeEnabled();
  },
};

/** A visibility-only save still differs from a matching score. */
export const UncertainPublicZero: StoryType = {
  render: () => <Story mode="uncertain-audience" />,
  play: async ({ canvasElement }) => {
    const canvas = await inspectFirst(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_my_ratings_edit() }));
    await userEvent.click(canvas.getByRole('combobox', { name: m.rating_visibility() }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: m.library_visibility_public() }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.subject_rating_control_save_public() }));
    await expect(await canvas.findByText(m.subject_rating_control_read_separate())).toBeVisible();
    const request = canvasElement.querySelector('[data-slot="rating-original-request"]');
    const current = canvasElement.querySelector('[data-slot="rating-current-answer"]');
    await expect(request).toHaveTextContent(m.subject_rating_control_original_save({ score: '0', max: '20' }));
    await expect(request).toHaveTextContent(m.library_visibility_public());
    await expect(current).toHaveTextContent(m.subject_rating_control_current_save({ score: '0', max: '20' }));
    await expect(current).toHaveTextContent(m.library_visibility_private());
    await expect(canvas.getByRole('button', { name: m.subject_rating_control_retry_save() })).toBeEnabled();
  },
};
