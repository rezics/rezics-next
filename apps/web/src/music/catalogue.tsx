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
import { browserAccess, type MusicAccess } from './transport';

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
  if (state !== 'signed-in' || !access) return null;
  return <CataloguePage key={JSON.stringify([epoch, props])} target={props} access={access} />;
}

function CataloguePage({ target, access }: { target: Target; access: MusicAccess }) {
  const [start, setStart] = useState(0);
  const [generation, reload] = useState(0);
  const [failed, fail] = useState(false);
  const [page, setPage] = useState<{ start: number; items: MusicRelease[] }>();
  const total = 'tracks' in target ? target.tracks.length : 1;
  const end = Math.min(total, start + MUSIC_PAGE_SIZE);
  const ids = JSON.stringify(
    'tracks' in target
      ? { recordingIds: [...new Set(target.tracks.slice(start, end).map((t) => t.recording))] }
      : { versionIds: [target.versionId] },
  );
  const search = useOperation('subject.search_about');
  useEffect(() => {
    let live = true;
    fail(false);
    void access.music('resolve', JSON.parse(ids)).then(
      ({ items }) => {
        if (live) setPage({ start, items });
      },
      () => {
        if (live) fail(true);
      },
    );
    return () => {
      live = false;
    };
  }, [access, ids, start, generation]);
  const single = total === 1;
  const items = page?.start === start ? page.items : undefined;
  if (single && (!items?.length || failed)) return null;
  const controls = (
    <div className="grid min-w-0 gap-2">
      {total > MUSIC_PAGE_SIZE && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" disabled={start === 0} onClick={() => setStart(start - MUSIC_PAGE_SIZE)}>
            {m.board_directory_previous()}
          </Button>
          <span>
            {start + 1}–{end} / {total}
          </span>
          <Button variant="outline" disabled={end === total} onClick={() => setStart(end)}>
            {m.board_directory_next()}
          </Button>
        </div>
      )}
      {failed ? (
        <Button variant="outline" onClick={() => reload(generation + 1)}>
          {m.guide_retry()}
        </Button>
      ) : !items ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !items.length ? (
        <p>{m.open_music_empty()}</p>
      ) : (
        <Suspense fallback={null}>
          <OnlineTracks
            access={access}
            canSearch={search}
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
