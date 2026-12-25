import { useMemo } from 'react';
import { Sharing } from '../../../sharing-view';
import { AuthShell } from '../../../frame';
import { AppJourney } from './app-journey';
import { ConnectedExample, sharingFixture, type SharingScenario } from './sharing-fixture';
function Example({ scenario }: { scenario: SharingScenario }) {
  const sharing = useMemo(() => sharingFixture(scenario), [scenario]);
  return (
    <AppJourney key={scenario} start={scenario === 'connected' ? '/security' : '/sharing'} sharing={sharing}>
      {scenario === 'connected' ? (
        <ConnectedExample sharing={sharing} />
      ) : (
        <AuthShell>
          <Sharing transport={sharing.transport} />
        </AuthShell>
      )}
    </AppJourney>
  );
}

export default {
  title: 'Account/Connected Applications/Optional Data Sharing',
  id: 'pages-account-sharing',
  component: Example,
  parameters: { docs: { story: { inline: false } } },
};

export const ManageSharing = { args: { scenario: 'grants' } };
export const LostSharingReply = { args: { scenario: 'lostReply' } };
export const InterruptedRefresh = { args: { scenario: 'readback' } };
export const ExpiredAtConfirmation = { args: { scenario: 'stale' } };
export const NoApprovals = { args: { scenario: 'empty' } };
export const ConnectedApp = {
  name: 'Check sharing for one of two Book clubs',
  args: { scenario: 'connected' },
  beforeEach() {
    const previous = window.location.href;
    window.history.replaceState(window.history.state, '', '#connections');
    return () => window.history.replaceState(window.history.state, '', previous);
  },
};
export const SameName = { args: { scenario: 'sameName' } };
