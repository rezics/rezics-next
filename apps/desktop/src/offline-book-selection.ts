import { randomUUID } from 'node:crypto';
import type { OfflineBookAuthority, ResolvedOfflineBookAuthority } from './offline-book-authority';
import type { OfflineBookStore } from './offline-book-store';
import { isBookChapterCheckpoint } from './protocol';

type Selection = {
  store: OfflineBookStore;
  authority: OfflineBookAuthority;
  scope: ResolvedOfflineBookAuthority;
  href: string;
  active: () => boolean;
};
type Ticket = { id: string; until: number; instance?: string; delivering?: boolean };

const unavailable = { state: 'unavailable' } as const;
const expired = { state: 'expired' } as const;
const changed = { state: 'changed' } as const;

/** The trusted host binds the visit and its single admitted address before handing out this port. */
export function selectOfflineChapter({ store, authority, scope, href, active }: Selection) {
  let pending: Ticket | undefined;

  async function inspect() {
    if (!active() || !(await authority.stillCurrent(scope))) return;
    return store.inspect(scope.owner, href, async () => (await authority.stillCurrent(scope)) && active());
  }

  return {
    async previewExactChapter(input: { href: string }) {
      if (input.href !== href || href.length > 1024 || !isBookChapterCheckpoint(href)) return unavailable;
      const ticket: Ticket = { id: randomUUID(), until: Date.now() + 60_000 };
      pending = ticket;
      const copy = await inspect().catch(() => undefined);
      if (pending !== ticket || ticket.until <= Date.now() || !active()) return expired;
      if (!copy) return unavailable;
      ticket.instance = copy.instance;
      return { state: 'ready', previewId: ticket.id, chapter: copy.chapter } as const;
    },

    async exportExactChapterInfo({ previewId }: { previewId: string }) {
      const ticket = pending;
      if (!ticket?.instance || ticket.id !== previewId || ticket.delivering || ticket.until <= Date.now())
        return expired;
      ticket.delivering = true;
      try {
        if (!active()) return expired;
        // A new server observation can retire an otherwise unchanged cookie or reconnect an offline reader.
        if ((await authority.resolve()).state === 'unavailable') return unavailable;
        const copy = await inspect();
        if (pending !== ticket || ticket.until <= Date.now() || !active()) return expired;
        if (copy === undefined) return unavailable;
        if (!copy || copy.instance !== ticket.instance) return changed;
        return { state: 'exported', chapter: copy.chapter } as const;
      } catch {
        return unavailable;
      } finally {
        if (pending === ticket) pending = undefined;
      }
    },

    cancelExactChapterPreview({ previewId }: { previewId: string }) {
      const cancelled = !!pending && pending.id === previewId;
      if (cancelled) pending = undefined;
      return { cancelled };
    },
  };
}
