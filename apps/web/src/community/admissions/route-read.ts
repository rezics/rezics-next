import type { QueryClient } from '@tanstack/react-query';
import { isNotFound, notFound } from '@tanstack/react-router';
import type { ReadCredentialMode } from '../../reader/lifetime/contract';
import { browserObservation, cachedBrowserSession, sessionStateSnapshot } from '../../reader/lifetime/index';
import { personalRead } from '../../session/reading-policy';
import type { CommunityRoutePage } from '../current-route-page';
import { readCommunityRoute } from '../protected-route';
import type { RealmPageTarget } from '../realm-page-lifetime';
import { previewRealm, validPreviewTarget, type RealmIntroduction } from './preview';
import { browserAdmissions } from './source';

export type IntroductionRead = {
  realmId: string;
  introduction: RealmIntroduction | null;
  checkedReader: number | null;
};

/** Only ordinary Realm links can open an introduction. Manage, content and address resolution stay closed. */
export async function readRealmLink(
  client: QueryClient,
  mode: ReadCredentialMode,
  target: RealmPageTarget,
  signal: AbortSignal,
  readHome: (credentialMode: ReadCredentialMode) => Promise<CommunityRoutePage>,
): Promise<CommunityRoutePage | IntroductionRead> {
  try {
    return await readCommunityRoute(client, mode, readHome);
  } catch (miss) {
    if (!isNotFound(miss) || signal.aborted || !validPreviewTarget(target)) throw miss;
    const source = personalRead.enabled ? browserObservation(client) : null;
    const before = source?.getSnapshot();
    const reader = before?.state === 'signed-in' ? before.observation : null;
    const checkedReader = reader?.id ?? null;
    const checked =
      miss.data && typeof miss.data === 'object' && 'checkedReader' in miss.data ? miss.data.checkedReader : null;
    if (checked !== checkedReader) throw notFound();
    // A direct session navigation can start before the browser observation has mounted.
    // In that case bind the prepared cache state and repeat the full route on mount.
    const prepared = source && mode === 'session' && !reader ? sessionStateSnapshot(client) : null;
    const session = source && (reader || prepared) ? cachedBrowserSession(client) : null;
    const subject =
      reader?.subject ??
      (prepared?.status === 'success' &&
      !prepared.isInvalidated &&
      prepared.fetchStatus === 'idle' &&
      session?.state === 'signed-in'
        ? (session.subject ?? null)
        : null);
    const assertCurrent = () => {
      if (prepared && prepared !== sessionStateSnapshot(client)) throw notFound();
      signal.throwIfAborted();
      const now = source?.getSnapshot();
      if ((now?.state === 'signed-in' ? now.observation.id : null) !== checkedReader) throw notFound();
    };
    const introduction = await previewRealm({ data: { target, reader: subject }, signal });
    assertCurrent();
    if (introduction) return { realmId: introduction.realmId, introduction, checkedReader };
    // A hidden Realm has no introduction. Check a UUID only for this authenticated invitee.
    // Never place their title, application, invitation or decision in route data.
    if (target.kind === 'realm' && subject && session?.subject === subject && session.csrfToken) {
      const own = await browserAdmissions(subject, session.csrfToken).mine(target.id, signal);
      assertCurrent();
      if (
        own.kind === 'ready' &&
        own.value.entry?.kind === 'invitation' &&
        (own.value.entry.state === 'pending' || own.value.settlement === 'processing' || own.value.member)
      )
        return { realmId: target.id, introduction: null, checkedReader };
    }
    throw miss;
  }
}
