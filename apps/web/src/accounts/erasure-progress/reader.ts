import type { Page, Selection } from './data';

const followIntervals = [4_000, 8_000, 15_000, 30_000, 60_000];

/** Follow only the pending observation held by this account and viewer. */
export class ErasureReader {
  private page: Page = { status: 'loading' };
  private generation = 0;
  private checks = 0;
  private listeners = new Set<() => void>();
  constructor(
    private selection: Selection,
    private read: () => Promise<Page>,
    private isCurrent: () => boolean = () => true,
  ) {}
  snapshot = () => this.page;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private replace(page: Page) {
    this.page = page;
    for (const listener of this.listeners) listener();
  }
  clear() {
    this.generation++;
    this.replace({ status: 'loading' });
  }
  clearIfStale() {
    if (!this.isCurrent()) this.clear();
  }
  followDelay() {
    return this.page.status === 'ready' && this.page.value.state === 'pending'
      ? (followIntervals[this.checks] ?? null)
      : null;
  }
  async follow(previous: Page) {
    if (this.page !== previous || this.followDelay() === null) return;
    await this.observe(true);
  }
  async reload() {
    this.checks = 0;
    this.replace({ status: 'loading' });
    await this.observe(false);
  }
  private async observe(following: boolean) {
    const generation = ++this.generation;
    if (!this.isCurrent()) return this.clear();
    let page: Page;
    try {
      page = await this.read();
    } catch {
      page = { status: 'unavailable' };
    }
    if (generation !== this.generation) return;
    if (!this.isCurrent()) return this.clear();
    if (
      page.status === 'ready' &&
      (page.viewerId !== this.selection.viewerId || page.value.accountId !== this.selection.accountId)
    )
      page = { status: 'unavailable' };
    if (following) this.checks++;
    this.replace({ ...page });
  }
}
