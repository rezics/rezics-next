import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { sendRecording } from '@rezics/client/music-library';
import type { MusicResponse, MusicSubmission } from '@rezics/operations/music';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { useDock } from './dock';
import { Credits, Facts, PlayButton } from './release';
import type { CreateEntry } from './submission';
import type { MusicAccess } from './transport';
import { acceptAudio, Introduction, Status, Upload } from './upload';

function Submission({ initial, review, access }: { initial: MusicSubmission; review: boolean; access: MusicAccess }) {
  const [item, setItem] = useState(initial);
  const [trashed, setTrashed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [action, confirm] = useState<'approve' | 'reject' | 'withdraw'>();
  const task = useRef<AbortController | null>(null);
  const dock = useDock();
  useLayoutEffect(
    () => () => {
      task.current?.abort();
    },
    [],
  );
  const pending = item.state === 'pending';
  async function send(file?: File) {
    if (task.current || (!file && !action)) return;
    const controller = new AbortController();
    task.current = controller;
    setError(false);
    setBusy(true);
    try {
      const { id, sha256 } = item;
      const key = crypto.randomUUID();
      const updated = file
        ? await sendRecording(access.music, item, file, controller.signal, setItem)
        : action === 'withdraw'
          ? await access.music('withdraw', { id }, key)
          : await access.music('review', { id, sha256, approve: action === 'approve' }, key);
      if (item.id === dock?.current) dock.close();
      if (updated.state === 'trashed') setTrashed(true);
      else setItem(updated);
      confirm(undefined);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      setBusy(false);
      task.current = null;
    }
  }
  if (trashed) return null;
  const canWithdraw = !review;
  return (
    <li className="grid min-w-0 gap-3 py-5">
      <div className="flex items-center gap-3">
        {((review && pending) || (!review && item.state === 'published')) && (
          <PlayButton items={[item]} index={0} call={access.music} preview={pending} />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold wrap-anywhere">{item.title}</h2>
          <Facts item={item} license={false} />
        </div>
        <Status item={item} />
      </div>
      <Credits item={item} />
      {!review && <Introduction id={item.versionId} title={item.title} />}
      {item.state === 'uploading' && !review && (
        <label className="grid gap-2 text-sm font-medium">
          {m.open_music_resume()}
          <Input
            type="file"
            accept={acceptAudio}
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void send(file);
            }}
          />
        </label>
      )}
      {error && <p role="alert">{m.open_music_failed()}</p>}
      {busy && <p role="status">{m.candidate_loading()}</p>}
      {action ? (
        <div className="space-y-2">
          <p>
            {action === 'withdraw' ? m.open_music_withdraw() : action === 'approve' ? m.av_approve() : m.av_reject()} ·{' '}
            <bdi>{item.title}</bdi>
          </p>
          <div className="flex gap-2">
            <Button
              variant={action === 'approve' ? 'default' : 'destructive'}
              disabled={busy}
              onClick={() => void send()}
            >
              {m.contribution_confirm()}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => confirm(undefined)}>
              {m.action_cancel()}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {review && pending && (
            <>
              <Button onClick={() => confirm('approve')}>{m.av_approve()}</Button>
              <Button variant="outline" onClick={() => confirm('reject')}>
                {m.av_reject()}
              </Button>
            </>
          )}
          {canWithdraw && (
            <Button variant="outline" disabled={busy} onClick={() => confirm('withdraw')}>
              {m.realm_publication_withdraw()}
            </Button>
          )}
          {busy && item.state === 'uploading' && (
            <Button variant="outline" onClick={() => task.current?.abort()}>
              {m.feeds_sparseissue_stop()}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function Queue({ access, queue }: { access: MusicAccess; queue: 'mine' | 'review' }) {
  const [history, setHistory] = useState(() => firstCursorPage());
  const [generation, reload] = useState(0);
  const [error, setError] = useState(false);
  const [page, setPage] = useState<MusicResponse['list']>();
  const dock = useDock();
  const close = dock?.close;
  useLayoutEffect(
    () => () => {
      if (queue === 'review') close?.();
    },
    [queue, close, history, generation],
  );
  useEffect(() => {
    let live = true;
    setPage(undefined);
    setError(false);
    const cursor = history.at(-1)?.cursor;
    void access.music('list', { queue, ...(cursor && { cursor }) }).then(
      (result) => {
        if (live) setPage(result);
      },
      () => {
        if (live) setError(true);
      },
    );
    return () => {
      live = false;
    };
  }, [history, generation, queue, access]);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <VisitedPageNavigation
          section={queue === 'review' ? m.realm_publication_review_button() : m.open_music_mine()}
          busy={!error && !page}
          {...cursorPageNavigation(history, page?.next, setHistory)}
        />
        <Button variant="ghost" disabled={!error && !page} onClick={() => reload(generation + 1)}>
          {m.creator_offers_refresh()}
        </Button>
      </div>
      {error ? (
        <p role="alert">{m.open_music_failed()}</p>
      ) : !page ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !page.items.length ? (
        <p role="status">{m.open_music_empty()}</p>
      ) : (
        <ol className="divide-y border-t">
          {page.items.map((item) => (
            <Submission key={item.id} initial={item} review={queue === 'review'} access={access} />
          ))}
        </ol>
      )}
    </div>
  );
}

export function MusicStudio({
  access,
  create,
  canCreate,
  upload,
  review,
  view,
}: {
  access: MusicAccess;
  create: CreateEntry;
  canCreate: boolean;
  upload: boolean;
  review: boolean;
  view: boolean;
}) {
  const [section, setSection] = useState<'upload' | 'mine' | 'review'>(upload ? 'upload' : 'review');
  const [revision, refresh] = useState(0);
  return (
    <div className="grid min-w-0 gap-5 pb-32 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading>{m.studio_music_title()}</PageHeading>
        {view && (
          <ShellPathLink className="text-sm font-medium underline" href={'/' + getLocale() + '/music'} path="/music">
            {m.open_music_title()}
          </ShellPathLink>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['upload', m.library_import_upload()],
            ['mine', m.open_music_mine()],
            ['review', m.realm_publication_review_button()],
          ] as const
        ).map(
          ([value, title]) =>
            (value === 'review' ? review : upload) && (
              <Button
                key={value}
                variant={section === value ? 'secondary' : 'ghost'}
                aria-pressed={section === value}
                onClick={() => setSection(value)}
              >
                {title}
              </Button>
            ),
        )}
      </div>
      {upload && (
        <div className="min-w-0" hidden={section !== 'upload'}>
          <Upload access={access} create={create} canCreate={canCreate} done={() => refresh((v) => v + 1)} />
        </div>
      )}
      {section !== 'upload' && <Queue key={section + revision} access={access} queue={section} />}
    </div>
  );
}
