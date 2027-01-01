import { expectSelectValue } from '../../support/select-option';
import { useCallback } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  exactLoanStoryIds,
  illustrativeLoan,
  illustrativeLoanPage,
  loanStoryBoundary,
  loanStoryNonOwner,
  resetLoansStoryMode,
  setLoansStoryMode,
  type LoansStoryMode,
} from '../../../kernel/fake/loans';
import { preparePairedCopies } from '../../../kernel/fake/copies-editor';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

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

function LoansStory({
  mode,
  copy = false,
  denied = false,
  path,
}: {
  mode: LoansStoryMode;
  copy?: boolean;
  denied?: boolean;
  path?: string;
}) {
  const prepareFixture = useCallback(() => {
    const release = prepareStoryServerRequests();
    const paired =
      mode === 'counter' || mode === 'calendar' || mode === 'paired' || mode === 'planning' || mode === 'pages';
    setLoansStoryMode(mode);
    if (copy) setCopiesStoryMode('one');
    if (paired) setCopiesStoryMode(denied ? 'denied-detail' : 'loan-window');
    return () => {
      resetLoansStoryMode();
      if (copy || paired) setCopiesStoryMode('many');
      release();
    };
  }, [mode, copy, denied]);
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={
        path ?? (copy ? '/library/copies' : mode === 'history' ? '/library/loans?filter=history' : '/library/loans')
      }
      prepareFixture={prepareFixture}
    />
  );
}

function prepareChangedCopy() {
  const release = prepareStoryServerRequests();
  const reset = preparePairedCopies('changed');
  return () => {
    reset();
    release();
  };
}

export const CounterReturns: Story = {
  name: 'Find a name across pages and recheck individual returns',
  render: () => <LoansStory mode="counter" path="/library/loans?direction=lent&dueThrough=2026-11-18" />,
  parameters: {
    docs: {
      description: {
        story:
          'Find River Lee. Keep both matches on the first page and both on the next, including the undated loan. During review another session returns the journal and renews the cloth binding. The first return loses its acknowledgement. Retry the original command. Check the saved return, then review the remaining copies.',
      },
    },
  },
};

export const ReadingGroup: Story = {
  name: 'Plan a reading group with two borrowers and a digital edition',
  render: () => <LoansStory mode="planning" />,
};

export const ChangedCalendar: Story = {
  name: 'One copy returns and one is renewed during calendar review',
  render: () => <LoansStory mode="calendar" />,
};

export const LaterDeadline: Story = {
  name: 'Recover an interrupted extension on the second page',
  render: () => <LoansStory mode="pages" path="/library/loans?direction=lent&dueThrough=2026-11-18" />,
};

export const ExpiredPlan: Story = {
  name: 'Restart an expired loan page with the same cutoff',
  render: () => <LoansStory mode="pages" path="/library/loans?direction=lent&dueThrough=2026-11-18&cursor=meeting-0" />,
};

export const HoldingUnavailable: Story = {
  name: 'Copy access lost between loan list and review',
  render: () => <LoansStory mode="paired" denied />,
};

export const ChangedCopy: Story = {
  name: 'Copy edited between loan list and review',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/library/loans" prepareFixture={prepareChangedCopy} />
  ),
};

export const OpenDueUndated: Story = {
  name: 'Return one of two copies lent to the same reader',
  tags: ['interaction'],
  render: () => <LoansStory mode="paired" />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const [, review] = await main.findAllByRole('button', { name: m.library_loans_inspect() });
    review!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await main.findByRole('heading', { name: m.library_loans_inspect() })).toHaveFocus();
    await within(review!.closest('li')!.querySelector('section')!).findByText(
      'Blue cloth binding, gold star on the spine.',
    );
    const mark = main.getByRole('button', { name: m.library_loans_return() });
    await userEvent.click(mark);
    await expect(main.getByRole('heading', { name: m.library_loans_return() })).toHaveFocus();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_back() }));
    await expect(mark).toHaveFocus();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_close() }));
    await expect(review).toHaveFocus();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Camille borrowed two copies of The Little Prince on the same day. The blue cloth copy is on the next inventory page. Review it, check its binding, then go Back or record the return and reopen it in History.',
      },
    },
  },
};
export const ReturnedHistory: Story = {
  name: 'Illustrative: returned history, deleted and missing copies',
  tags: ['interaction'],
  render: () => <LoansStory mode="history" />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const loan = illustrativeLoanPage('history').items[1]!.loan;
    const reviewRow = async () => {
      const row = (await main.findByText(m.library_loans_copy_missing())).closest('li');
      if (!row) throw new Error('The returned loan must have its own history row.');
      const item = within(row);
      return item.getByRole('button', { name: m.library_loans_inspect() });
    };
    await userEvent.click(await reviewRow());
    await userEvent.click(main.getByRole('link', { name: m.library_loan_exact_heading() }));
    await main.findByRole('heading', { level: 1, name: m.library_loan_exact_heading() });
    await userEvent.click(await main.findByText(m.library_copy_compare_identifiers(), { selector: 'summary' }));
    await expect(await main.findByText(loan.id, { exact: true })).toBeVisible();
    await expect(main.getByText(loan.copyId, { exact: true })).toBeVisible();
    await expect(main.queryByRole('button', { name: m.library_loans_return() })).toBeNull();
    const back = main.getByRole<HTMLAnchorElement>('link', { name: m.library_copy_exact_back_to_loans() });
    await expect(new URL(back.href).searchParams.get('filter')).toBe('history');
    await expect(back.href).not.toContain(loan.id);
    await userEvent.click(back);
    await main.findByRole('heading', { level: 1, name: m.library_loans_heading() });
    const review = await reviewRow();
    await expect(review).toHaveFocus();
    await expect(review).toHaveAttribute('aria-expanded', 'false');
  },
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
  tags: ['interaction'],
  render: () => <LoansStory mode="uncertain" />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const review = await main.findByRole('button', { name: m.library_loans_inspect() });
    await userEvent.click(review);
    await waitFor(() => expect(main.getByRole('button', { name: m.library_loans_return() })).toBeEnabled());
    await userEvent.click(main.getByRole('button', { name: m.library_loans_return() }));
    await userEvent.click(main.getByRole('button', { name: m.library_loans_return() }));
    await expect(await main.findByText(m.library_loans_unknown())).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_close() }));
    await userEvent.click(review);
    await userEvent.click(main.getByRole('button', { name: m.library_loans_retry_exact() }));
    const receipt = await main.findByText(m.library_loans_receipt());
    await expect(receipt).toBeVisible();
    const loan = illustrativeLoan();
    const received = within(document.getElementById(receipt.getAttribute('aria-describedby')!)!);
    await userEvent.click(received.getByText(m.library_copy_compare_identifiers(), { selector: 'summary' }));
    await expect(received.getByText(loan.id)).toBeVisible();
    await expect(received.getByText(loan.copyId)).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.library_loans_filter_history() }));
    await main.findByText(m.library_loans_returned(), { selector: 'dt' });
    await userEvent.click(main.getByRole('button', { name: m.library_loans_inspect() }));
    await expect(main.getByRole('link', { name: m.library_loan_exact_heading() })).toHaveAttribute(
      'href',
      expect.stringContaining(loan.id),
    );
    await userEvent.click(main.getByRole('link', { name: m.library_loans_filter_open() }));
    await expect(await main.findByText(m.library_loans_empty())).toBeVisible();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Review the loan, choose Mark returned and submit the supplied day. The fixture saves the receipt but loses the first acknowledgement. Close and reopen the same row, then Retry original command. Check the exact receipt, then visit History and Open to see where the loan remains.',
      },
    },
  },
};
export const ConflictRecovery: Story = {
  name: 'Illustrative: compare a changed loan before starting a fresh review',
  tags: ['interaction'],
  render: () => <LoansStory mode="conflict" />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: m.library_loans_inspect() }));
    await waitFor(() => expect(main.getByRole('button', { name: m.library_loans_return() })).toBeEnabled());
    await userEvent.click(main.getByRole('button', { name: m.library_loans_return() }));
    await userEvent.click(main.getByRole('button', { name: m.library_loans_return() }));
    await expect(await main.findByText('2026-12-01')).toBeVisible();
    await expect(main.getByText(m.library_loans_conflict())).toBeVisible();
    await expect(main.getByRole('button', { name: m.curation_discard_reload() })).toBeEnabled();
  },
  parameters: {
    docs: {
      description: {
        story:
          'The first return conflicts with a changed revision. The new due date appears alongside the attempted return. Discard the draft to review current operations. Only a fresh decision can record a return.',
      },
    },
  },
};
export const SelectedCopyCreation: Story = {
  name: 'Illustrative: lend and return the selected copy',
  tags: ['interaction'],
  render: () => <LoansStory mode="copy" copy />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await main.findByRole('button', { name: m.library_copy_more_actions() });
    await userEvent.click(await main.findByRole('link', { name: m.library_copy_loans() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_loans_heading() })).toBeVisible();
    await userEvent.click(await main.findByRole('link', { name: m.library_loans_create() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_copy_heading() })).toBeVisible();
    await userEvent.click(await main.findByRole('link', { name: m.library_copy_open_exact() }));
    const inspect = await main.findByRole('button', { name: m.library_loans_inspect() });
    await userEvent.click(inspect);
    await expect(await main.findByRole('button', { name: m.library_copy_label_download() })).toBeVisible();
    await userEvent.click(await main.findByRole('button', { name: m.library_loans_create() }));
    await userEvent.type(main.getByRole('textbox', { name: m.library_loans_borrower_name() }), 'Mina, reading group');
    await userEvent.click(main.getByRole('button', { name: m.library_loans_submit() }));
    await expect(await main.findByText(m.library_loans_receipt())).toBeVisible();
    await expect(await main.findByText(m.library_loans_open_copy())).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_close() }));
    await expect(inspect).toHaveFocus();
    await userEvent.click(inspect);
    const mark = await main.findByRole('button', { name: m.library_loans_return() });
    await expect(mark).toBeEnabled();
    await userEvent.click(mark);
    await expect(main.getByRole('heading', { name: m.library_loans_return() })).toHaveFocus();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_return() }));
    await expect(await main.findByText(m.library_loans_receipt())).toHaveFocus();
    const returned = main.getByText(m.library_loans_returned(), { selector: 'dt' });
    await expect(returned.nextElementSibling).toHaveTextContent(loanStoryBoundary.today);
    const available = await main.findByText(m.library_loans_no_open_copy());
    await expect(available).toBeVisible();
    await expect(main.getByText(m.library_loans_receipt())).toHaveFocus();
    await expect(main.queryByRole('button', { name: m.library_loans_return() })).toBeNull();
    await expect(main.getByRole('button', { name: m.library_loans_create() })).toBeEnabled();
    await userEvent.click(main.getByRole('button', { name: m.library_loans_close() }));
    await expect(inspect).toHaveFocus();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Record a loan from the exact copy. After its current state appears, reopen review to mark it returned. Check the receipt and the new availability together.',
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
    await waitFor(() => expect(main.getByRole('button', { name: m.library_loans_calendar_download() })).toBeEnabled());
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
    await expect(main.queryByText(loan.id, { exact: true })).not.toBeInTheDocument();
    await expect(main.queryByText(loan.copyId, { exact: true })).not.toBeInTheDocument();
    await expect(main.queryByText(loan.dueOn!, { exact: true })).not.toBeInTheDocument();
    await expect(main.queryByRole('button', { name: m.library_loans_extend() })).not.toBeInTheDocument();
    await expect(main.queryByRole('button', { name: m.library_loans_calendar_download() })).not.toBeInTheDocument();
  },
};

function prepareFilteredLoanFixture() {
  const release = prepareExactLoanFixture();
  setCopiesStoryMode('one');
  return () => {
    setCopiesStoryMode('many');
    release();
  };
}

export const FilteredLoanReturn: Story = {
  name: 'Due through Saturday, return from loan and copy details',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/library/loans?direction=lent&dueThrough=2026-11-14"
      prepareFixture={prepareFilteredLoanFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: m.library_loans_inspect() }));
    await userEvent.click(main.getByRole('link', { name: m.library_loan_exact_heading() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_loan_exact_heading() })).toBeVisible();
    async function returnToFilteredLoans() {
      const back = main.getByRole<HTMLAnchorElement>('link', { name: m.library_copy_exact_back_to_loans() });
      const query = new URL(back.href).searchParams;
      expect(query.get('direction')).toBe('lent');
      expect(query.get('dueThrough')).toBe('2026-11-14');
      await userEvent.click(back);
      await expectSelectValue(await main.findByRole('combobox', { name: m.library_loans_direction() }), 'lent');
      expect(await main.findByText(m.library_loans_overdue())).toBeVisible();
      expect(main.queryByText('Kokoro')).toBeNull();
    }
    await returnToFilteredLoans();
    const review = main.getByRole('button', { name: m.library_loans_inspect() });
    await expect(review).toHaveFocus();
    await expect(review).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(await main.findByRole('link', { name: m.library_copy_open_exact() }));
    await expect(await main.findByRole('heading', { level: 1, name: m.library_copy_exact_heading() })).toBeVisible();
    await userEvent.click(await main.findByText(m.library_copy_compare_identifiers(), { selector: 'summary' }));
    await expect(await main.findByText(illustrativeLoan().copyId, { exact: true })).toBeVisible();
    await returnToFilteredLoans();

    await userEvent.click(await main.findByRole('link', { name: m.library_copy_open_exact() }));
    await main.findByRole('heading', { level: 1, name: m.library_copy_exact_heading() });
    await userEvent.click(await main.findByRole('button', { name: m.library_loans_inspect() }));
    await userEvent.click(await main.findByRole('link', { name: m.library_loan_exact_heading() }));
    await main.findByRole('heading', { level: 1, name: m.library_loan_exact_heading() });
    await returnToFilteredLoans();
  },
};
