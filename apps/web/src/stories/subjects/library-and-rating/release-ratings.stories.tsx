import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import accounts from '../../../kernel/recorded/accounts.json';
import { bookRealm } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { editions, releases, prepareReleaseRatings, realmName } from '../../support/release-ratings';
import { chooseSelectOptionByName, chooseSelectValue } from '../../support/select-option';

const meta = {
  title: 'Subjects/Library and Rating/Release Ratings',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function journey(pair: typeof editions, interrupt = false): Story {
  const href = (index: number) =>
    subjectViewHref({ id: pair.targets[index]!, label: pair.label }, getLocale(), 'overview');
  const prepare = () => prepareReleaseRatings(pair, interrupt);
  let context: PageStoryContext;
  return {
    tags: ['interaction'],
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={accounts.accounts[0]!.id}
        credentialMode="session"
        prepareFixture={prepare}
        path={href(0)}
        onReady={(visit) => {
          context = visit;
        }}
      />
    ),
    play: async ({ canvasElement }) => {
      await pageReady({ canvasElement });
      const answer = async (index: number, score?: string) => {
        const slot = await waitFor(() => {
          expect(context.router.state.status).toBe('idle');
          expect(context.queryClient.isFetching()).toBe(0);
          const node = canvasElement.querySelector<HTMLElement>(
            `[data-slot="release-rating"][data-subject="${pair.targets[index]}"]`,
          );
          expect(node?.querySelector('summary')).toBeVisible();
          return node!;
        });
        if (!slot.hasAttribute('open')) await userEvent.click(slot.querySelector('summary')!);
        const area = within(slot);
        await area.findByText(pair.label, { exact: true });
        await expect(slot).toHaveTextContent(pair.distinctions[index]!);
        await chooseSelectValue(await area.findByRole('combobox', { name: m.review_rating_source() }), bookRealm);
        if (interrupt) await userEvent.click(await area.findByRole('button', { name: m.threads_next_page() }));
        await chooseSelectOptionByName(
          await area.findByRole('combobox', { name: m.home_question_label() }),
          pair === editions ? pair.question.label + ' · ' + pair.question.meaning : pair.question.label,
        );
        const trigger = await area.findByRole('button', { name: (name) => name.includes(pair.question.label) });
        await userEvent.click(trigger);
        const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
          name: pair.question.label,
        });
        const editor = within(dialog);
        await editor.findByRole('radio', { name: '4' });
        await expect(dialog).toHaveTextContent(pair.distinctions[index]!);
        if (!score) {
          await expect(editor.getByRole('radio', { name: '4' })).toBeChecked();
          return;
        }
        await expect(editor.queryByRole('radio', { checked: true })).toBeNull();
        await userEvent.click(editor.getByText(score));
        await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
        if (interrupt && index === 0) {
          await userEvent.click(await editor.findByRole('button', { name: m.subject_rating_control_read_current() }));
          const retry = await editor.findByRole('button', { name: m.subject_rating_control_retry_save() });
          await waitFor(() => expect(retry).toBeEnabled());
          await userEvent.click(retry);
        }
        await waitFor(() => expect(trigger).toHaveTextContent(m.work_rating_saved({ score: score + ' / 4' })));
        await expect(slot).toHaveTextContent(
          m.work_rating_members({ name: realmName }) + ' · ' + m.work_rating_count({ count: '0' }),
        );
        await waitFor(() => expect(dialog).not.toBeInTheDocument());
      };
      await answer(0, '4');
      await context.router.navigate({ href: href(1) });
      await answer(1, '0');
      await context.router.navigate({ href: href(0) });
      await answer(0);
    },
  };
}

export const TranslationByEdition = journey(editions, true);
export const ReliabilityByRelease = journey(releases);
