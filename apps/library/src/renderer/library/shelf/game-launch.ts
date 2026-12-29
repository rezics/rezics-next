import type { Instance, Session } from '@rezics/launcher-contract';
import type { LaunchSetup } from '../../../plugins/builtin-plugins';
import type { DesktopApi } from '../../../shared/desktop';
import type { TrackingMode } from '../../game-lifetime';

export function activeGameLabel(session: Session) {
  return session.protection ? 'Protected play' : session.pid ? 'Playing' : 'Check game';
}

export function launchGame(
  api: Pick<DesktopApi, 'launch'>,
  instance: Instance,
  setup: LaunchSetup | undefined,
  tracking: TrackingMode = 'direct',
) {
  if (instance.kind === 'minecraft' || instance.openSource)
    return tracking === 'direct' ? api.launch(instance.id) : api.launch(instance.id, tracking);
  // A null revision selects the original local game. Omitting it would accept a newly activated mod profile.
  if (setup?.revision === undefined) throw new Error('Review the launch setup before playing.');
  return api.launch(instance.id, tracking === 'direct' ? undefined : tracking, setup.revision);
}
