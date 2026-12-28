import type { DestinationId } from '@rezics/launcher-contract';
import type { DesktopOverlayStatus, OverlayStatus } from '../shared/desktop';

type Attempt = { sessionId: string; destination: DestinationId };

// The panel and the desktop can issue overlapping requests, including for the same link.
export class SessionLinks {
  #sessionId: string | undefined;
  #latest: Attempt | undefined;
  #failed: Attempt | undefined;

  constructor(
    private readonly openDestination: (sessionId: string, destination: DestinationId) => Promise<void>,
    private readonly notify: () => void,
  ) {}

  setSession(sessionId: string | undefined) {
    if (sessionId === this.#sessionId) return;
    this.#sessionId = sessionId;
    this.#latest = undefined;
    this.#failed = undefined;
  }

  desktopStatus(status: OverlayStatus): DesktopOverlayStatus {
    return this.#failed ? { ...status, failedLink: this.#failed } : status;
  }

  async open(sessionId: string, destination: DestinationId) {
    const attempt = { sessionId, destination };
    if (this.#sessionId === sessionId) {
      this.#latest = attempt;
      if (this.#failed) {
        this.#failed = undefined;
        this.notify();
      }
    }
    try {
      await this.openDestination(sessionId, destination);
    } catch {
      if (this.#latest === attempt) {
        this.#failed = attempt;
        this.notify();
      }
      throw new Error('Could not open this game link.');
    }
  }
}
