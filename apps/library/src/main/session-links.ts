import type { DestinationId, LauncherApi, Session } from '@rezics/launcher-contract';
import type { DesktopOverlayStatus, OverlayStatus } from '../shared/desktop';

type Attempt = NonNullable<DesktopOverlayStatus['failedLink']>;

// The panel and the desktop can issue overlapping requests, including for the same link.
export class SessionLinks {
  #sessionId: string | undefined;
  #pid: number | undefined;
  #latest: Attempt | undefined;
  #failed: Attempt | undefined;

  constructor(
    private readonly openDestination: LauncherApi['openDestination'],
    private readonly notify: () => void,
  ) {}

  setSession(session: Session | null) {
    // Manual confirmation can keep the session ID after the game exits.
    if (session?.sessionId === this.#sessionId && session?.pid === this.#pid) return;
    this.#sessionId = session?.sessionId;
    this.#pid = session?.pid;
    this.#latest = undefined;
    this.#clearFailure();
  }

  #clearFailure() {
    if (!this.#failed) return;
    this.#failed = undefined;
    this.notify();
  }

  desktopStatus(status: OverlayStatus): DesktopOverlayStatus {
    return this.#failed ? { ...status, failedLink: this.#failed } : status;
  }

  async open(sessionId: string, destination: DestinationId, selection?: number) {
    const attempt = { sessionId, destination };
    if (this.#sessionId === sessionId) {
      this.#latest = attempt;
      this.#clearFailure();
    }
    try {
      await this.openDestination(sessionId, destination, selection);
    } catch {
      if (this.#latest === attempt) {
        this.#failed = attempt;
        this.notify();
      }
      throw new Error('Could not open this game link.');
    }
  }
}
