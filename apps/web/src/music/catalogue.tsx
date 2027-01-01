import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { MUSIC_PAGE_SIZE, type MusicRelease } from '@rezics/operations/music';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { useDock } from './dock';
import { browserAccess, ReadFailure, type MusicAccess } from './transport';

const OnlineTracks = lazy(() => import('./online-tracks'));
type Target = { versionId: string } | { tracks: { recording: string; occurrence: string; title: string }[] };
export function CatalogueAudio(props: Target) {
  const dock = useDock();
  return dock ? <AdmittedAudio {...props} /> : null;
}
function AdmittedAudio(props: Target) {
  const admitted = useOperation('music.view');
  return admitted ? <AccountAudio {...props} /> : null;
}

function AccountAudio(props: Target) {
  const { state, subject, csrfToken } = useSession();
  const session = readerSessionSource(useQueryClient());
  const epoch = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const access = useMemo(
    () => (subject && csrfToken ? browserAccess({ expectedReader: subject, expectedCredential: csrfToken }) : null),
    [subject, csrfToken],
  );
  const search = useOperation('subject.search_about');
  if (state !== 'signed-in' || !access) return null;
  return <CataloguePage key={JSON.stringify([epoch, props])} target={props} access={access} canSearch={search} />;
}

export function CataloguePage({ target, access, canSearch }: { target: Target; access: MusicAccess; canSearch: boolean }) {
  const [start, setStart] = useState(0);
  const [generation, reload] = useState(0);
  const [failure, fail] = useState<'retry' | 'denied'>();
  const [page, setPage] = useState<{ start: number; items: MusicRelease[] }>();
  const total = 'tracks' in target ? target.tracks.length : 1;
  const end = Math.min(total, start + MUSIC_PAGE_SIZE);
  const ids = JSON.stringify(
    'tracks' in target
      ? { recordingIds: [...new Set(target.tracks.slice(start, end).map((t) => t.recording))] }
      : { versionIds: [target.versionId] },
  );
  useEffect(() => {
    let live = true;
    fail(undefined);
    void access.music('resolve', JSON.parse(ids)).then(
      ({ items }) => {
        if (live) setPage({ start, items });
      },
      (error: unknown) => {
        if (!live) return;
        setPage(undefined);
        fail(error instanceof ReadFailure && [401, 403, 404, 410].includes(error.status) ? 'denied' : 'retry');
      },
    );
    return () => {
      live = false;
    };
  }, [access, ids, start, generation]);
  const single = total === 1;
  const items = page?.start === start ? page.items : undefined;
  if (failure === 'denied' || (single && !failure && !items?.length)) return null;
  const controls = (
    <div className="grid min-w-0 gap-2">
      <OffsetPageNavigation
        label={m.open_music_title()}
        offset={start}
        size={MUSIC_PAGE_SIZE}
        total={total}
        onOffsetChange={setStart}
      />
      {failure === 'retry' ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span role="status">{m.open_music_title()} · {m.open_music_failed()}</span>
          <Button type="button" variant="outline" onClick={() => reload(generation + 1)}>
            {m.guide_retry()}
          </Button>
        </div>
      ) : !items ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !items.length ? (
        <p>{m.open_music_empty()}</p>
      ) : (
        <Suspense fallback={null}>
          <OnlineTracks
            access={access}
            canSearch={canSearch}
            items={items}
            tracks={'tracks' in target ? target.tracks.slice(start, end) : []}
          />
        </Suspense>
      )}
    </div>
  );
  if (single) return controls;
  return (
    <details className="min-w-0 text-sm">
      <NativeDisclosureSummary>{m.open_music_title()}</NativeDisclosureSummary>
      {controls}
    </details>
  );
}
