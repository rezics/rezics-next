import { handoffTransport } from '../../../routes/-studio-handoff';
import type {
  HandoffCandidate,
  HandoffRecipient,
  HandoffScope,
  HandoffTransport,
  OrderPage,
  OrderRow,
} from '../../../studio/manuscript-handoff-contract';
import { PageStory } from '../../page';
import { author, catalogueId, opening, prepareManuscript } from './studio-manuscript-fixture';

const team: HandoffCandidate = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000081',
  kind: 'organization',
  displayName: 'Harbor Editions',
  handle: 'harbor',
};
const person: HandoffCandidate = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000082',
  kind: 'actor',
  displayName: 'Mara Lee',
  handle: 'mara',
};
const editor = { accountId: person.id, authnEpoch: 1 };
type Scene =
  | 'books'
  | 'choose'
  | 'assigned'
  | 'unavailable'
  | 'edit'
  | 'another-book'
  | 'revoked'
  | 'changed'
  | 'interrupted'
  | 'rejoined'
  | 'restored'
  | 'withheld';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
function group(start: number, ...titles: string[]): OrderRow[] {
  return titles.map((title, offset) => ({
    ordinal: start + offset,
    occurrenceId: id(start + offset + 100),
    title,
    canSwapNext: offset + 1 < titles.length,
  }));
}

// Twenty raw slots per page, repeating the last slot. A repeated label and a completely
// sparse continuation distinguish real positions from the visible row index.
function orderWindow(rows: OrderRow[], page?: OrderPage) {
  const start = !page
    ? 0
    : 'cursor' in page
      ? Number(page.cursor)
      : rows.find((row) => row.occurrenceId === page.focus)?.ordinal;
  if (start === undefined) return null;
  const window = rows.filter((row) => row.ordinal >= start && row.ordinal < start + 20);
  const items = window
    .map((row, i) => ({ ...row, canSwapNext: row.canSwapNext && !!window[i + 1] }))
    .filter((row, i, all) => row.canSwapNext || all[i - 1]?.canSwapNext);
  if (page && 'focus' in page && items[0]?.occurrenceId !== page.focus) return null;
  return { items, nextCursor: rows.some((row) => row.ordinal >= start + 20) ? String(start + 19) : null };
}

function prepare(scope: HandoffScope, scene: Scene, manage: boolean, bookId: string) {
  return () => {
    const release = manage ? prepareManuscript('returning-author')() : null;
    const viewer = manage ? author : editor;
    let recipient: HandoffRecipient =
      scene === 'assigned' || scene === 'unavailable' ? { kind: 'organization', id: team.id, role: 'member' } : null;
    let title = opening.title;
    const originalPair = group(scene === 'restored' ? 0 : 1, 'A return ticket', 'The crossing');
    let rows = scene === 'unavailable' ? [] : [...originalPair];
    if (scene !== 'unavailable' && scene !== 'restored') {
      rows.push(
        ...group(6, 'The keeper’s log', 'The keeper’s log', 'A lamp in the fog'),
        ...group(18, 'At low tide', 'The night watch', 'The relief boat'),
        ...group(61, 'Last call', 'Home again'),
      );
    }
    let version = 1;
    let revision = 800;
    let revoked = false;
    let lost: string | null = null;
    let returned = false;
    const leave = () => {
      if (document.visibilityState !== 'hidden') return;
      if (scene === 'withheld') {
        // One chapter becomes unavailable without a change to the structure or the grant.
        rows = rows.filter((row) => row.ordinal > 2);
      } else if (scene === 'restored' && version === 2) {
        // The first return confirms the saved order. The author restores both positions on the next absence.
        if (returned) {
          rows = originalPair;
          revision++;
          version++;
        }
        returned = true;
      }
    };
    if (scene === 'withheld' || scene === 'restored') document.addEventListener('visibilitychange', leave);
    const original = handoffTransport.send;
    const send: HandoffTransport['send'] = async (data) => {
      if (revoked || data.catalogueId !== bookId || ('scope' in data && data.scope !== scope))
        return { state: 'denied' };
      const etag = JSON.stringify(scope + '-' + version);
      if (data.op === 'open') {
        if (data.accountId !== viewer.accountId || data.manage !== manage) return { state: 'denied' };
        const identity = scene !== 'unavailable' && [person, team].find((entry) => entry.id === recipient?.id);
        const base = { state: 'ready' as const, viewer, recipient, etag, ...(identity ? { identity } : {}) };
        if (scope === 'title') return { ...base, scope, title };
        const window = orderWindow(rows, data.page);
        return window ? { ...base, scope, revisionId: id(revision), ...window } : { state: 'stale' };
      }
      if (data.expectedViewer.accountId !== viewer.accountId || data.expectedViewer.authnEpoch !== viewer.authnEpoch)
        return { state: 'denied' };
      if (data.op === 'swap' && lost === JSON.stringify(data)) {
        if (scene === 'rejoined') {
          // Same structure, new membership. The old command cannot return a receipt.
          lost = null;
          return { state: 'denied' };
        }
        return { state: 'saved', revisionId: id(revision) };
      }
      if (data.etag !== etag) return { state: 'stale' };
      if (data.op === 'lookup' && manage) {
        const query = data.query.replace(/^@/, '').toLowerCase();
        const candidate = [team, person].find((entry) => entry.handle === query || entry.id === query);
        return candidate ? { state: 'found', candidate } : { state: 'missing' };
      }
      if (data.op === 'assign' && manage) {
        recipient = data.recipient;
      } else if (!manage && (data.op === 'rename' || data.op === 'swap')) {
        if (scene === 'revoked') {
          revoked = true;
          return { state: 'denied' };
        }
        if (scope === 'title' && data.op === 'rename') title = data.title;
        else if (scope === 'order' && data.op === 'swap') {
          const i = rows.findIndex((row) => row.occurrenceId === data.firstOccurrenceId);
          const first = rows[i];
          const second = rows[i + 1];
          if (!first?.canSwapNext || second?.occurrenceId !== data.secondOccurrenceId) return { state: 'stale' };
          if (scene === 'changed' && version === 1) {
            revision++;
            version++;
            rows = group(2, 'New departure', 'Arrival');
            return { state: 'stale' };
          }
          if (scene === 'rejoined' && version === 1) {
            lost = JSON.stringify(data);
            version++;
            return { state: 'uncertain' };
          }
          rows[i] = { ...first, occurrenceId: second.occurrenceId, title: second.title };
          rows[i + 1] = { ...second, occurrenceId: first.occurrenceId, title: first.title };
          revision++;
          version++;
          if (scene === 'interrupted' && !lost) {
            lost = JSON.stringify(data);
            return { state: 'uncertain' };
          }
          return { state: 'saved', revisionId: id(revision) };
        } else return { state: 'denied' };
      } else return { state: 'denied' };
      version++;
      return { state: 'saved' };
    };
    handoffTransport.send = send;
    return () => {
      if (handoffTransport.send === send) handoffTransport.send = original;
      document.removeEventListener('visibilitychange', leave);
      release?.();
    };
  };
}

export function HandoffPage({ scope, scene }: { scope: HandoffScope; scene: Scene }) {
  const manage = ['books', 'choose', 'assigned', 'unavailable'].includes(scene);
  // A second assignment shares the chapter labels and both ends of the first Book ID.
  const bookId = scene === 'another-book' ? id(123456000071) : catalogueId;
  const path = scene === 'books' ? '/studio?books=1' : '/studio?' + scope + (manage ? 'Editor=' : '=') + bookId;
  return (
    <PageStory
      path={path}
      visitor="Signed In"
      accountId={manage ? author.accountId : editor.accountId}
      credentialMode="session"
      prepareFixture={prepare(scope, scene, manage, bookId)}
    />
  );
}
