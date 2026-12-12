import type { QueryClient } from '@tanstack/react-query';
import { viewerExposureLifetime, viewerExposureQuery } from '../../src/kernel/viewer-exposure';

export function offerAdmission(client: QueryClient) {
  const lifetime = viewerExposureLifetime(client);
  const release = lifetime.subscribe(() => {});
  function viewerKey() {
    const current = lifetime.getSnapshot();
    return viewerExposureQuery(current.state === 'signed-in' ? current.observation : undefined).queryKey;
  }
  function admit(allowed: boolean, audience = 'viewer') {
    const admitted = allowed ? ['purchases'] : [];
    if (audience === 'anonymous') return client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted });
    const current = lifetime.getSnapshot();
    if (current.state === 'signed-in')
      client.setQueryData(viewerKey(), { subject: current.observation.subject, admitted });
  }
  return { admit, viewerKey, release };
}
