import { useCallback } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../.storybook/react-start';
import {
  exactLoanStoryIds,
  illustrativeLoan,
  loanStoryNonOwner,
  resetLoansStoryMode,
  setLoansStoryMode,
  type LoansStoryMode,
} from '../kernel/fake/loans';
import { setCopiesStoryMode } from '../kernel/fake/copies-page-stories';
import { m } from '../paraglide/messages.js';
import { PageStory } from './page';

const meta = {
  title: 'Library/Copies/Loans',
  id: 'pages-library-loans',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative contract-shaped fixtures, not native recordings. These stories mount the installed routes and consumers. Use the existing viewport toolbar at phone and desktop widths; navigate with Tab, Enter and Back/Close. No native or visual acceptance is claimed.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function LoansStory({ mode, copy = false }: { mode: LoansStoryMode; copy?: boolean }) {
  const prepareFixture = useCallback(() => {
    setLoansStoryMode(mode);
    if (copy) setCopiesStoryMode('one');
    return () => {
      resetLoansStoryMode();
      if (copy) setCopiesStoryMode('many');
    };
  }, [mode, copy]);
  return (
    <PageStory
      visitor="Signed In"
      path={copy ? '/library/copies' : mode === 'history' ? '/library/loans?filter=history' : '/library/loans'}
      prepareFixture={prepareFixture}
    />
  );
}

export const OpenDueUndated: Story = {
  name: 'Illustrative: open, due and undated',
  render: () => <LoansStory mode="open" />,
  parameters: {
    docs: {
      description: {
        story:
          'Review one row, choose Extend or Mark returned, then Back. Only the chosen operation has fields. Close returns focus to that row. Native row order and supplied dates remain visible.',
      },
    },
  },
};
export const ReturnedHistory: Story = {
  name: 'Illustrative: returned history, deleted and missing copies',
  render: () => <LoansStory mode="history" />,
  parameters: {
    docs: {
      description: {
        story:
          'Returned records survive deleted or missing copies. Review shows terminal history without inventing return or extension permission.',
      },
    },
  },
};
export const ConcealedContext: Story = {
  name: 'Illustrative: concealed people and work context',
  render: () => <LoansStory mode="concealed" />,
  parameters: {
    docs: {
      description: {
        story:
          'Work context is withheld, outside this view or unsupported. Private loans remain visible; concealed people have no identity or destination ID.',
      },
    },
  },
};
export const UnknownExactRetry: Story = {
  name: 'Illustrative: unknown outcome, original receipt retry',
  render: () => <LoansStory mode="uncertain" />,
  parameters: {
    docs: {
      description: {
        story:
          'Review the loan, choose Mark returned and submit the supplied day. The fixture saves the receipt but loses the first acknowledgement. Close and reopen the same row, then Retry original command. It returns that exact receipt, not a second return. Current reads remain explicit.',
      },
    },
  },
};
export const ConflictRecovery: Story = {
  name: 'Illustrative: conflict, explicit current read and fresh review',
  render: () => <LoansStory mode="conflict" />,
  parameters: {
    docs: {
      description: {
        story:
          'The first command conflicts with a changed revision. Refresh current loans beside that refusal, then confirm focus reaches the current list heading if you stay with the refresh. Review the changed loan and deliberately choose another operation. This is a new request after a definitive first refusal.',
      },
    },
  },
};
export const SelectedCopyCreation: Story = {
  name: 'Illustrative: record a loan for the selected copy',
  render: () => <LoansStory mode="copy" copy />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await main.findByRole('button', { name: m.library_copy_more_actions() });
    await userEvent.click(await main.findByRole('link', { name: m.library_copy_loans() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_loans_heading() })).toBeVisible();
    await userEvent.click(await main.findByRole('link', { name: m.library_loans_create() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_copy_heading() })).toBeVisible();
    await expect(await main.findByRole('button', { name: m.library_copy_more_actions() })).toBeVisible();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Inspect the copy through the installed Copies route. Keep a Copy field focused while its initial loan read completes, then Review and Close to check the return focus. Choose Record a loan, enter a private counterparty and save. Use the explicit current refresh and check its visible destination. The command captures this copy and revision; loan fields do not join Copy Save.',
      },
    },
  },
};

function prepareExactLoanFixture() {
  const releaseRequests = prepareStoryServerRequests();
  setLoansStoryMode('open');
  return () => {
    resetLoansStoryMode();
    releaseRequests();
  };
}

function ExactLoanStory({ loanId, accountId }: { loanId: string; accountId?: string }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      path={`/library/loans/${loanId}`}
      prepareFixture={prepareExactLoanFixture}
    />
  );
}

export const ExactLoanOverdue: Story = {
  name: 'Illustrative: overdue exact loan and calendar link consent',
  tags: ['interaction'],
  render: () => <ExactLoanStory loanId={exactLoanStoryIds.overdue} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByText(m.library_loans_overdue(), { exact: true })).toBeVisible();
    await expect(main.getByRole('heading', { name: m.library_loan_exact_heading() })).toBeVisible();
    await expect(main.getByText(illustrativeLoan().dueOn!)).toBeVisible();
    await expect(main.getByRole('link', { name: m.library_copy_exact_back_to_loans() })).toBeVisible();
    await expect(main.getByRole('button', { name: m.library_loans_calendar_download() })).toBeEnabled();
    const includeLink = main.getByRole('checkbox', { name: m.library_loans_calendar_include_link() });
    await expect(includeLink).not.toBeChecked();
    await expect(includeLink).toHaveAccessibleDescription(m.library_loans_calendar_link_help());
    await userEvent.click(includeLink);
    await expect(includeLink).toBeChecked();
    await userEvent.click(includeLink);
    await expect(includeLink).not.toBeChecked();
  },
};

export const ExactLoanUndated: Story = {
  name: 'Illustrative: undated exact loan',
  tags: ['interaction'],
  render: () => <ExactLoanStory loanId={exactLoanStoryIds.undated} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const [state] = await main.findAllByText(m.library_loans_undated(), { exact: true });
    await expect(state).toBeVisible();
    await expect(main.queryByRole('button', { name: m.library_loans_calendar_download() })).not.toBeInTheDocument();
    const extend = main.getByRole('button', { name: m.library_loans_extend() });
    await userEvent.click(extend);
    await expect(await main.findByRole('heading', { name: m.library_loans_extend() })).toHaveFocus();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_back() }));
    await expect(extend).toHaveFocus();
  },
};

export const ExactLoanConcealed: Story = {
  name: 'Illustrative: another account opens the exact loan link',
  render: () => <ExactLoanStory loanId={exactLoanStoryIds.overdue} accountId={loanStoryNonOwner} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByText(m.library_loan_exact_forbidden(), { exact: true })).toBeVisible();
    await expect(main.getByRole('link', { name: m.library_copy_exact_back_to_loans() })).toBeVisible();
    const loan = illustrativeLoan();
    await expect(main.queryByText(loan.copyId, { exact: true })).not.toBeInTheDocument();
    await expect(main.queryByText(loan.dueOn!, { exact: true })).not.toBeInTheDocument();
    await expect(main.queryByRole('button', { name: m.library_loans_extend() })).not.toBeInTheDocument();
    await expect(main.queryByRole('button', { name: m.library_loans_calendar_download() })).not.toBeInTheDocument();
  },
};
