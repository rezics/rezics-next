import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { holding, platformCopies, setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { resetLoansStoryMode, setLoansStoryMode } from '../../../kernel/fake/loans';
import accounts from '../../../kernel/recorded/accounts.json';
import { referenceSubjects } from '../../../kernel/fake/reference-showcase';
import { game } from '../../../kernel/fixtures/game-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';
import { openResourceDetails } from '../../support/resource-details';

const arcade = { id: referenceSubjects.platform.id, name: referenceSubjects.platform.labels.en! };
const title = { ...game, type: 'schema:VideoGame' };
const former = holding(829, title, 'physical', arcade, 'LA-401', 'Player one', 'disposed', '2026-02-15');
const current = holding(830, title, 'physical', arcade, 'LA-402', 'Player one');

function preparePlatform() {
  setCopiesStoryMode('platforms', [...platformCopies, former, current]);
  setLoansStoryMode('copy');
  return () => {
    setCopiesStoryMode('many');
    resetLoansStoryMode();
  };
}

let platformVisit: PageStoryContext | undefined;
function capturePlatform(context: PageStoryContext) {
  platformVisit = context;
  return () => {
    if (platformVisit === context) platformVisit = undefined;
  };
}

function ReferenceSubject({
  entry,
  member = false,
  fragment = '',
}: {
  entry: keyof typeof referenceSubjects;
  member?: boolean;
  fragment?: string;
}) {
  const item = referenceSubjects[entry];
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return (
    <PageStory
      path={path.href + fragment}
      accountId={entry === 'recipe' && member ? accounts.accounts[0]!.id : undefined}
      visitor={member ? 'Signed In' : 'Signed Out'}
      credentialMode={member ? 'session' : 'anonymous'}
      prepareFixture={entry === 'platform' ? preparePlatform : undefined}
      {...(entry === 'platform' && { onReady: capturePlatform })}
      previewNewTabs
    />
  );
}

const meta = {
  title: 'Subjects/Reference Sections/Subject Details',
  id: 'pages-subjects-reference-details',
  component: ReferenceSubject,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ReferenceSubject>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Place: Story = { args: { entry: 'place' } };
export const Event: Story = { args: { entry: 'event' } };
export const StoryEvent: Story = { args: { entry: 'story', member: true } };
export const ApproximateEvent: Story = { args: { entry: 'earlyFestival' } };
export const Platform = { args: { entry: 'platform', member: true } } satisfies Story;
export const PlatformCopyStatus: Story = {
  args: Platform.args,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: m.subject_platform_copies() });
    if (!platformVisit) throw new Error('Platform router did not mount.');
    const { history } = platformVisit.router;
    const origin = history.location.href;
    const href = `/${getLocale()}/library/copies?platformId=${arcade.id}`;
    for (const [name, status, copy] of [
      [m.subject_platform_copies(), null, former],
      [m.subject_platform_owned(), 'owned', current],
    ] as const) {
      const link = canvas.getByRole('link', { name });
      link.focus();
      await userEvent.keyboard('{Enter}');
      const form = await canvas.findByRole('form', { name: m.library_copy_filters_active() });
      await expect(history.location.href).toBe(status ? href + '&status=owned' : href);
      const filters = new FormData(form as HTMLFormElement);
      await expect(filters.get('platformId')).toBe(arcade.id);
      await expect(filters.get('status')).toBe(status);
      const rows = [...canvasElement.querySelectorAll<HTMLElement>('[data-copy-row]')];
      await expect(rows.map((row) => row.dataset.copyRow)).toEqual(status ? [current.id] : [former.id, current.id]);
      const row = rows.find((item) => item.dataset.copyRow === copy.id)!;
      await expect(row).toHaveTextContent(game.label);
      const details = await openResourceDetails(row, m.library_copy_history_details());
      await expect(details.getByText('physical')).toBeVisible();
      await expect(details.getByText(copy.status)).toBeVisible();
      await userEvent.keyboard('{Escape}');
      await waitFor(() =>
        expect(within(row).getByRole('button', { name: m.library_copy_more_actions() })).toHaveFocus(),
      );
      history.back();
      await waitFor(() => expect(canvas.getByRole('link', { name })).toHaveFocus());
      await expect(history.location.href).toBe(origin);
    }
  },
};
export const Concept: Story = { args: { entry: 'concept' } };
export const Recipe: Story = { args: { entry: 'recipe' } };
export const RecipeMissingStep: Story = { args: { entry: 'recipe', fragment: '#step:en:removed' } };
export const RecipeStep: Story = { args: { entry: 'recipe', fragment: '#step:en:simmer', member: true } };
export const Sparse: Story = { args: { entry: 'sparse' } };
export const Product: Story = { args: { entry: 'generic' } };
