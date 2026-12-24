import { LibraryApplicationContext, useLibraryApplication } from '../../../library/application';
import { ExactLoanCurrent } from '../../../library/loan-exact';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SessionRecoveryPage } from '../../../session/recovery';

const meta = {
  title: 'Site Shell/Errors and Recovery/Private Destination',
  id: 'pages-private-destination',
  component: SessionRecoveryPage,
  args: { locale: 'en', pathname: '/en/library/copies' },
} satisfies Meta<typeof SessionRecoveryPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SessionStatusUnavailable: Story = {};

const loan = '019a0000-0000-7000-8000-000000000002';

function InterruptedLoan() {
  const application = useLibraryApplication();
  return (
    <LibraryApplicationContext.Provider
      value={{ ...application, useSession: () => ({ state: 'unavailable', csrfToken: null }) }}
    >
      <ExactLoanCurrent id={loan} locale={getLocale()} />
    </LibraryApplicationContext.Provider>
  );
}

export const LoanSessionLost: Story = {
  render: () => (
    <PatternStory path={`/library/loans/${loan}?filter=overdue`}>
      <InterruptedLoan />
    </PatternStory>
  ),
};
