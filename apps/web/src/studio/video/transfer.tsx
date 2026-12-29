import type { VideoSubmission, VideoTrackCount } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { hashKey } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import type { VideoProgress, VideoTransfer } from '../../video/producer';
import { size } from './format';
import { Pages } from './pages';
import { failureStatus, useStudio, type Command } from './session';
import type { Prepared } from './source';

type TransferProblem = 'retryInfo' | 'missing' | 'noAccess' | 'interrupted' | 'stale';

type Start = { draft: VideoSubmission; prepared: Prepared };

export function useTransfer(
  submissionId: string,
  snapshot: VideoSubmission | undefined,
  command: Command,
  replace: (record: VideoSubmission) => void,
) {
  const { client, producer, accountId, current, dirty } = useStudio();
  const controller = useRef<AbortController | null>(null);
  const awaiting = useRef<Start | undefined>(undefined);
  const [active, setActive] = useState(false);
  const [progress, update] = useState<VideoProgress>();
  const [issue, report] = useState<TransferProblem>();
  const [counts, complete] = useState<VideoTrackCount[]>();
  useLayoutEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
    },
    [],
  );

  function opened(session: VideoSubmission, { draft, prepared }: Start) {
    // A successful start consumes exactly one revision. Never mix a new encode with previously reserved bytes.
    if (
      session.id !== draft.id ||
      session.packageRevisionId !== draft.packageRevisionId ||
      session.revision !== draft.revision + 1 ||
      session.subjectId !== draft.subjectId ||
      session.timelineId !== draft.timelineId ||
      session.context !== draft.context ||
      session.reservedParts !== 0 ||
      session.confirmedParts !== 0 ||
      hashKey([session.plan]) !== hashKey([prepared.plan])
    ) {
      replace(session);
      report('stale');
      return;
    }
    void run(session, prepared);
  }

  function start(draft: VideoSubmission, prepared: Prepared) {
    const request = { draft, prepared };
    command.run(
      (options) => client.start({ id: draft.id, revision: draft.revision, plan: prepared.plan }, options),
      (session) => opened(session, request),
      () => {
        awaiting.current = request;
      },
    );
  }

  // The file stays in this visit across a failed readback. Refresh only reads the saved session.
  useLayoutEffect(() => {
    const pending = awaiting.current;
    if (!pending || !snapshot || snapshot === pending.draft || !current()) return;
    awaiting.current = undefined;
    opened(snapshot, pending);
  }, [snapshot]);

  async function run(record: VideoSubmission, prepared?: Prepared) {
    if (!current() || controller.current) return;
    const { id, packageRevisionId: sessionId } = record;
    replace(record);
    if (
      id !== submissionId ||
      sessionId !== submissionId ||
      record.state !== 'uploading' ||
      !record.actions.includes('upload')
    )
      return;
    const job = new AbortController();
    const { signal } = job;
    controller.current = job;
    setActive(true);
    dirty.current = true;
    complete(undefined);
    update(undefined);
    report(undefined);
    const live = () => !signal.aborted && current() && controller.current === job;
    const transfer: VideoTransfer = {
      accountId,
      sessionId,
      signal,
      upload(part, bytes, uploadSignal) {
        if (!live()) throw new DOMException('Retired video transfer', 'AbortError');
        return client.upload(id, part, bytes, AbortSignal.any([signal, uploadSignal]));
      },
      onProgress(value) {
        if (live()) update(value);
      },
    };
    try {
      const api = await producer();
      if (!live()) return;
      let parts: VideoTrackCount[];
      try {
        const result = prepared
          ? await api.produceVideo({ ...transfer, ...prepared })
          : await api.recoverVideo(transfer);
        parts = result.counts;
      } catch (error) {
        if (error instanceof api.VideoRestartRequired) {
          if (live()) report('retryInfo');
          return;
        }
        throw error;
      }
      if (!live()) return;
      complete(parts);
    } catch (error) {
      const status = failureStatus(error);
      if (live()) report(status === 401 || status === 403 ? 'noAccess' : status === 409 ? 'stale' : 'interrupted');
    } finally {
      if (controller.current === job && current()) {
        if (signal.aborted) report('interrupted');
        // A stopped transfer may still have committed slots. Refresh authoritative counts before retry.
        const check = new AbortController();
        controller.current = check;
        const next = await client
          .read({ id }, { signal: AbortSignal.any([check.signal, AbortSignal.timeout(10000)]) })
          .catch(() => undefined);
        if (current() && controller.current === check) {
          if (!check.signal.aborted && next?.id === id && next.packageRevisionId === sessionId) replace(next);
          else report(check.signal.aborted ? 'interrupted' : 'missing');
          controller.current = null;
          dirty.current = false;
          setActive(false);
        }
      }
    }
  }

  function seal(record: VideoSubmission) {
    if (!counts || !record.subjectId || !record.actions.includes('seal')) return;
    const { id, revision, packageRevisionId } = record;
    function sealed() {
      complete(undefined);
      void producer()
        .then((api) => api.forgetVideo(packageRevisionId, accountId))
        .catch(() => {});
    }
    command.run(
      (options) => client.seal({ id, revision, counts }, options),
      (updated) => {
        sealed();
        replace(updated);
      },
      sealed,
    );
  }
  return {
    active,
    progress,
    issue,
    start,
    run,
    seal,
    clearIssue: () => report(undefined),
    complete: !!counts,
    stop: () => controller.current?.abort(),
  };
}

function Inventory({ record }: { record: VideoSubmission }) {
  const { copy, client, locale } = useStudio();
  const [show, toggle] = useState(false);
  return (
    <div className="video-group">
      <Button
        className="ui-control w-fit"
        type="button"
        variant="outline"
        aria-expanded={show}
        onClick={() => toggle(!show)}
      >
        {copy.inventory}
      </Button>
      {show && (
        <Pages
          id={record.id}
          label={copy.inventory}
          read={(cursor, signal) => client.inventory({ id: record.id, ...(cursor ? { cursor } : {}) }, { signal })}
        >
          {(page) => (
            <ol className="divide-y">
              {page.items.map((part) => (
                <li key={part.trackId + '-' + part.index} className="video-row py-1.5">
                  <span>
                    {copy.track} {part.trackId} · #{part.index}
                  </span>
                  <span>{size(part.byteCount, locale)}</span>
                  <strong>{part.confirmed ? copy.confirmed : copy.missingPart}</strong>
                </li>
              ))}
            </ol>
          )}
        </Pages>
      )}
    </div>
  );
}

export function Transfer({
  record,
  transfer,
  locked,
}: {
  record: VideoSubmission;
  transfer: ReturnType<typeof useTransfer>;
  locked: boolean;
}) {
  const { copy, locale } = useStudio();
  const { progress, active, issue } = transfer;
  const count = active && progress ? progress.confirmedParts : record.confirmedParts;
  const total = active && progress ? progress.producedParts : record.reservedParts;
  const bytes = active && progress ? progress.confirmedBytes : record.confirmedBytes;
  const indeterminate = record.state === 'uploading' && !transfer.complete && total === count;
  const canResume = record.actions.includes('upload');
  const canSeal = transfer.complete && !!record.subjectId && record.actions.includes('seal');
  return (
    <div className="video-group">
      {active && (
        <label>
          {copy.convert} · {Math.round((progress?.conversion ?? 0) * 100)}%
          <progress max={1} value={progress?.conversion ?? 0} />
        </label>
      )}
      <label>
        {copy.delivery} · {indeterminate ? copy.confirmed + ' ' + count : count + ' / ' + total} · {size(bytes, locale)}
        {active && progress ? ' / ' + size(progress.producedBytes, locale) : null}
        {(!indeterminate || active) && <progress max={total || 1} value={indeterminate ? undefined : count} />}
      </label>
      {record.state !== 'uploading' && (
        <label>
          {copy.verify} · {record.verifiedParts} / {record.reservedParts}
          <progress max={record.reservedParts || 1} value={record.verifiedParts} />
        </label>
      )}
      {record.failure && (
        <p role="alert">
          <bdi>{record.failure}</bdi>
        </p>
      )}
      {record.state === 'uploading' && record.expiresAt && (
        <p className="video-muted">
          {copy.expires} · <time dateTime={record.expiresAt}>{new Date(record.expiresAt).toLocaleString(locale)}</time>
        </p>
      )}
      {active ? (
        <Button type="button" className="w-fit" variant="outline" onClick={transfer.stop}>
          {copy.stop}
        </Button>
      ) : (
        record.state === 'uploading' && (
          <>
            {issue && <p role="alert">{copy[issue]}</p>}
            {(canResume || canSeal) && (
              <div className="video-group">
                {canSeal && <p className="video-muted">{copy.sealInfo}</p>}
                {!issue && !transfer.complete && <p className="video-muted">{copy.retryInfo}</p>}
                <div className="video-row">
                  {canSeal && (
                    <Button type="button" disabled={locked} onClick={() => transfer.seal(record)}>
                      {copy.seal}
                    </Button>
                  )}
                  {canResume &&
                    !transfer.complete &&
                    issue !== 'retryInfo' &&
                    issue !== 'noAccess' &&
                    issue !== 'stale' && (
                      <Button type="button" disabled={locked} onClick={() => void transfer.run(record)}>
                        {copy.recover}
                      </Button>
                    )}
                  <Inventory record={record} />
                </div>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}

/** A protected master may be many gigabytes. Write one authorized chunk at a time to a user-picked file. */
export function SaveMaster({ record }: { record: VideoSubmission }) {
  const { copy, client, current } = useStudio();
  const [status, set] = useState('');
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const { id, digest } = record;
  if (!record.actions.includes('master') || !digest || !record.plan?.tracks.some((t) => t.kind === 'master'))
    return null;
  const picker = (
    window as Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle> }
  ).showSaveFilePicker;
  async function save() {
    if (!current() || active.current || !picker || !digest) return;
    const request = new AbortController();
    const { signal } = request;
    active.current = request;
    let writer: FileSystemWritableFileStream | undefined;
    const check = () => {
      signal.throwIfAborted();
      if (!current()) throw new DOMException('Visit ended', 'AbortError');
    };
    try {
      const handle = await picker!.call(window, { suggestedName: 'video-' + record.packageRevisionId + '.bin' });
      check();
      set(copy.wait);
      const master = await client.master({ id, digest }, { signal });
      check();
      if (
        !/^\/media\/video\/play\/[\w.-]+\/$/.test(master.baseUrl) ||
        record.plan?.tracks.find((t) => t.id === master.trackId)?.kind !== 'master' ||
        record.counts?.find((t) => t.trackId === master.trackId)?.count !== master.count
      )
        throw new Error('Unexpected master');
      writer = await handle.createWritable();
      for (let i = 1; i <= master.count; i++) {
        check();
        const response = await fetch(master.baseUrl + 't' + master.trackId + '-' + i + '.bin', {
          signal,
          mode: 'same-origin',
          credentials: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
        });
        check();
        if (response.status !== 200 || !response.body) throw new Error('Master unavailable');
        await response.body.pipeTo(writer, { preventClose: true, signal });
        set(i + ' / ' + master.count);
      }
      check();
      await writer.close();
      if (current()) set(copy.success);
    } catch (error) {
      await writer?.abort().catch(() => {});
      if (current())
        set(signal.aborted || (error instanceof DOMException && error.name === 'AbortError') ? '' : copy.missing);
    } finally {
      active.current = null;
    }
  }
  return (
    <div className="video-row">
      <Button
        variant="outline"
        type="button"
        disabled={!picker}
        onClick={() => (active.current ? active.current.abort() : void save())}
      >
        {active.current ? copy.stop : copy.download}
      </Button>
      <span role="status">{picker ? status : copy.fileUnavailable}</span>
    </div>
  );
}
