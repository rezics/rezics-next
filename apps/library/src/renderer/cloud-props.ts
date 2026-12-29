import type { Instance, Session } from '@rezics/launcher-contract';
import type { CloudCommands } from '../shared/cloud';
import type { DesktopApi } from '../shared/desktop';

export type CloudProps = {
  api: DesktopApi & CloudCommands;
  instances: Instance[];
  instance: Instance | undefined;
  openGame(id: string): void;
  accountId: string;
  overlaySession?: Pick<Session, 'sessionId' | 'startedAt'>;
  refresh(): void;
};
