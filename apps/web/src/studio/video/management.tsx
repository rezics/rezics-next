import type { VideoPublication, VideoSubmission } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { ReviewCut } from './cut-picker';
import { size } from './format';
import { GalleryLink } from './gallery';
import { Publication, Release, isReleaseIntent, type ReleaseIntent } from './publication';
import { Reason, WorkRestriction, useWorkPolicy } from './restriction';
import { Reading, useRead, useStudio, type Command } from './session';

type Decision =
  | { kind: 'approve' | 'reject' | 'appeal' | 'cancelUpload' | 'delete' | 'retire' }
  | { kind: 'suspend' | 'restoreDelivery' }
  | { kind: 'withdraw'; release: VideoPublication };

function ReviewPlayer({ record, digest }: { record: VideoSubmission; digest: string }) {
  const { client, preview } = useStudio();
  const read = useRead(digest, async (signal) => {
    const result = await client.preview({ id: record.id, digest }, { signal });
    if (
      result.packageRevisionId !== record.packageRevisionId ||
      result.timelineId !== record.timelineId ||
      (record.subjectId && result.subjectId !== record.subjectId)
    )
      throw new Error('Unexpected review package');
    return result;
  });
  return (
    <>
      <Reading read={read} />
      {read.value && preview(read.value, record.title)}
    </>
  );
}

function Preview({ record }: { record: VideoSubmission }) {
  const { copy } = useStudio();
  const [open, toggle] = useState(false);
  return (
    <>
      <Button
        type="button"
        className="ui-control w-fit"
        variant="outline"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? copy.close : copy.preview}
      </Button>
      {open && record.digest && <ReviewPlayer record={record} digest={record.digest} />}
    </>
  );
}

function DecisionForm({
  record,
  galleryTitle,
  intent,
  command,
  close,
}: {
  record: VideoSubmission;
  galleryTitle: string | undefined;
  intent: Decision;
  command: Command;
  close: () => void;
}) {
  const { copy, client, producer, accountId, locale } = useStudio();
  const { id, revision, digest, subjectId } = record;
  const { kind } = intent;
  const change = { id, revision };
  const reasonRequired = kind !== 'cancelUpload' && kind !== 'delete';
  const action = kind === 'restoreDelivery' ? copy.restore : copy[kind];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '');
    if (reasonRequired && !reason.trim()) return;
    switch (intent.kind) {
      case 'approve':
      case 'reject':
        if (!digest) return;
        return command.run((options) =>
          client.review(
            { ...change, digest, reason, decision: intent.kind === 'approve' ? 'approved' : 'rejected' },
            options,
          ),
        );
      case 'withdraw':
        if (!subjectId || record.state !== 'ready' || intent.release.subjectId !== subjectId) return;
        return command.run((options) =>
          client.withdraw(
            {
              ...change,
              subjectId,
              reason,
              publicationId: intent.release.id,
              publicationRevision: intent.release.revision,
            },
            options,
          ),
        );
      case 'appeal':
        return command.run((options) => client.appeal({ ...change, reason }, options));
      case 'suspend':
      case 'restoreDelivery':
        if (!subjectId || record.state !== 'ready') return;
        return command.run((options) =>
          client.moderate({ ...change, subjectId, reason, suspended: intent.kind === 'suspend' }, options),
        );
      case 'retire':
        if (!subjectId || !digest || !record.galleryStorage || !record.actions.includes('retire')) return;
        return command.run((options) => client.retire({ ...change, subjectId, digest, reason }, options));
      case 'delete':
      case 'cancelUpload':
        return command.run(async (options) => {
          const result =
            intent.kind === 'delete' ? await client.trash(change, options) : await client.cancel(change, options);
          void producer()
            .then((api) => api.forgetVideo(record.packageRevisionId, accountId))
            .catch(() => {});
          return result;
        });
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="video-group" disabled={command.locked}>
        <h2>
          {action} · <bdi>{record.title}</bdi>
        </h2>
        {intent.kind === 'suspend' && <p className="video-warning">{copy.suspendPackage}</p>}
        {record.galleryStorage && (kind === 'retire' || kind === 'approve') && (
          <div>
            <div className="video-row">
              <GalleryLink occurrence={record.galleryStorage} title={galleryTitle} />
              <span>{size(record.confirmedBytes, locale)}</span>
            </div>
            <p>{kind === 'retire' ? copy.retireGallery : copy.approveGallery}</p>
          </div>
        )}
        {(kind === 'delete' || kind === 'cancelUpload') && <p className="video-warning">{copy.trashWarning}</p>}
        {intent.kind === 'withdraw' && <Release release={intent.release} />}
        <p className="video-row">
          {copy.package}
          <ResourceIdentifier full label={copy.package} value={record.packageRevisionId} />
        </p>
        {kind === 'approve' && (
          <>
            <div className="video-row">
              {copy.timeline}
              <ResourceIdentifier full value={record.timelineId} label={copy.timeline} />
            </div>
            <p>{copy.reviewCut}</p>
          </>
        )}
        {digest && <code>{digest}</code>}
        {reasonRequired && <Reason />}
        <div className="video-row">
          <Button
            type="submit"
            className="ui-control"
            variant={
              ['delete', 'retire', 'withdraw', 'suspend', 'cancelUpload'].includes(kind) ? 'destructive' : 'default'
            }
          >
            {copy.confirm} · {action}
          </Button>
          <Button type="button" variant="outline" onClick={close}>
            {copy.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

type ManagementIntent = Decision | ReleaseIntent | { kind: 'work' };

export function Management({
  record,
  galleryTitle,
  command,
  managed,
  canModerate,
  onDecision,
}: {
  record: VideoSubmission;
  galleryTitle: string | undefined;
  command: Command;
  managed: boolean;
  canModerate: boolean;
  onDecision: (open: boolean) => void;
}) {
  const { copy, locale, dirty } = useStudio();
  const [intent, show] = useState<ManagementIntent>();
  useLayoutEffect(() => {
    if (!intent) return;
    onDecision(true);
    return () => onDecision(false);
  }, [intent, onDecision]);
  const work = useWorkPolicy(
    canModerate && intent?.kind === 'work' && record.subjectId
      ? { subjectId: record.subjectId, context: record.context }
      : undefined,
  );
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (intent) panel.current?.focus();
  }, [intent]);
  function close() {
    dirty.current = false;
    command.clear();
    show(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  }
  function action(item: ManagementIntent, label: string) {
    return (
      <Button
        type="button"
        className="ui-control"
        variant={item.kind === 'publish' || item.kind === 'approve' ? 'default' : 'outline'}
        disabled={command.locked || !!intent}
        onClick={(event) => {
          command.clear();
          opener.current = event.currentTarget;
          show(item);
        }}
      >
        {label}
      </Button>
    );
  }
  const allowed = record.actions;
  const ready = record.state === 'ready' && !!record.digest;
  const linked = ready && !!record.subjectId;
  const approved =
    linked && allowed.includes('publish') && record.review === 'approved' && !record.workSuspended && !record.suspended;
  return (
    <div className="video-stack">
      {ready && (
        <section className="video-group">
          <h2>
            {copy.review} · {copy[record.review]}
          </h2>
          <div className="video-row">
            {copy.timeline}
            <ResourceIdentifier value={record.timelineId} label={copy.timeline} />
            <span>
              {copy.revision} {record.revision}
            </span>
          </div>
          <code>{record.digest}</code>
          {record.reviewedBy && (
            <div className="video-row">
              <ResourceIdentifier value={record.reviewedBy} label={copy.review} />
              {record.reviewedAt && (
                <time dateTime={record.reviewedAt}>{new Date(record.reviewedAt).toLocaleString(locale)}</time>
              )}
            </div>
          )}
          {record.reason && (
            <p>
              <strong>{copy.reason}</strong> · <bdi>{record.reason}</bdi>
            </p>
          )}
          {record.appeal && (
            <p>
              <strong>{copy.appeal}</strong> · <bdi>{record.appeal}</bdi>
            </p>
          )}
          {allowed.includes('preview') && <Preview record={record} />}
          {allowed.includes('review') && record.subjectId && (
            <ReviewCut
              scope={{ subjectId: record.subjectId, context: record.context }}
              timelineId={record.timelineId}
            />
          )}
          <div className="video-row">
            {allowed.includes('review') && (
              <>
                {action({ kind: 'approve' }, copy.approve)}
                {action({ kind: 'reject' }, copy.reject)}
              </>
            )}
            {allowed.includes('appeal') && action({ kind: 'appeal' }, copy.appeal)}
          </div>
        </section>
      )}
      {(approved || record.publications.length > 0) && (
        <section className="video-group">
          <h2>{copy.release}</h2>
          {approved && (
            <div className="video-row">
              {action({ kind: 'publish' }, copy.publish)}
              {managed && action({ kind: 'replace' }, copy.replace)}
            </div>
          )}
          {record.publications.map((release) => (
            <div key={release.id} className="video-group border-t pt-3">
              <Release release={release} />
              {linked &&
                record.subjectId === release.subjectId &&
                (release.state === 'active' || release.state === 'scheduled'
                  ? allowed.includes('withdraw') && action({ kind: 'withdraw', release }, copy.withdraw)
                  : approved && action({ kind: 'restore', release }, copy.restore))}
            </div>
          ))}
        </section>
      )}
      <div className="video-row empty:hidden">
        {allowed.includes('cancel') && action({ kind: 'cancelUpload' }, copy.cancelUpload)}
        {linked &&
          allowed.includes('moderate') &&
          action(
            { kind: record.suspended ? 'restoreDelivery' : 'suspend' },
            (record.suspended ? copy.restore : copy.suspend) + ' · ' + copy.package,
          )}
        {canModerate && linked && action({ kind: 'work' }, copy.workRestrictions)}
        {allowed.includes('trash') &&
          (!record.galleryStorage || record.review !== 'approved') &&
          action({ kind: 'delete' }, copy.delete)}
        {linked && record.galleryStorage && allowed.includes('retire') && action({ kind: 'retire' }, copy.retire)}
      </div>
      {intent && (
        <div
          className="video-panel"
          tabIndex={-1}
          ref={panel}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.defaultPrevented && !command.locked) {
              event.preventDefault();
              close();
            }
          }}
        >
          {intent.kind === 'work' ? (
            <WorkRestriction read={work} command={command} close={close} />
          ) : isReleaseIntent(intent) ? (
            <Publication intent={intent} record={record} command={command} close={close} />
          ) : (
            <DecisionForm intent={intent} record={record} galleryTitle={galleryTitle} command={command} close={close} />
          )}
        </div>
      )}
    </div>
  );
}
