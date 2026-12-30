import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { CreatorCenter } from '../studio/creator-center';
import { creator } from './submission';
import { browserAccess } from './transport';

const Choices = lazy(() => import('./choices').then((m) => ({ default: m.ChoicesPage })));
const Studio = lazy(() => import('./studio').then((m) => ({ default: m.MusicStudio })));

export function MusicVisit({ mode }: { mode: 'about' | 'music' | 'studio' }) {
  const source = readerSessionSource(useQueryClient());
  const epoch = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const session = useSession();
  const locale = getLocale();
  const upload = useOperationAdmission('music.upload');
  const review = useOperationAdmission('music.review');
  const view = useOperationAdmission('music.view');
  const search = useOperationAdmission('subject.search_about');
  const create = useOperationAdmission('subject.create');
  const advanced = useOperationAdmission('subject.facets');
  const reader = useMemo(
    () =>
      session.state === 'signed-in' && session.subject && session.csrfToken
        ? { expectedReader: session.subject, expectedCredential: session.csrfToken }
        : null,
    [session.state, session.subject, session.csrfToken],
  );
  const access = useMemo(() => browserAccess(reader), [reader]);
  const fallback = (
    <p role="status" className="p-6">
      {m.candidate_loading()}
    </p>
  );
  const approvals =
    mode === 'studio' ? [upload, review, create] : mode === 'music' ? [view, search, advanced] : [search, advanced];
  if (session.state === 'unknown' || approvals.includes('unknown')) return fallback;
  const canUpload = upload === 'available';
  const canReview = review === 'available';
  const canSearch = search === 'available';
  const canView = view === 'available';
  if (
    ((mode !== 'about' || session.state !== 'signed-out') && !reader) ||
    (mode === 'studio' ? !canUpload && !canReview : mode === 'about' ? !canSearch : !canView)
  )
    return (
      <p role="alert" className="p-6">
        {m.open_music_failed()}
      </p>
    );
  return (
    <Suspense fallback={fallback} key={JSON.stringify([epoch, mode, locale, approvals])}>
      {mode === 'studio' && reader ? (
        <CreatorCenter section="music">
          <Studio
            access={access}
            create={creator(reader)}
            canCreate={create === 'available'}
            upload={canUpload}
            review={canReview}
            view={canView}
          />
        </CreatorCenter>
      ) : (
        <Choices
          music={mode === 'music'}
          access={access}
          studio={mode === 'music' && canUpload}
          canSearch={canSearch}
          advanced={advanced === 'available'}
        />
      )}
    </Suspense>
  );
}
