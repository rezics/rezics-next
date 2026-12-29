import type { VideoPublication, VideoSubmission } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { Publication, Release, isReleaseIntent, type ReleaseIntent } from './publication';
import { Reading, useRead, useStudio, type Command } from './session';

type Decision =
  | { kind: 'approve' | 'reject' | 'appeal' | 'cancelUpload' | 'delete' }
  | { kind: 'suspend' | 'restoreDelivery'; scope: 'work' | 'package' }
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
  intent,
  command,
  close,
}: {
  record: VideoSubmission;
  intent: Decision;
  command: Command;
  close: () => void;
}) {
  const { copy, client, dirty, producer, accountId } = useStudio();
  const { id, revision, digest } = record;
  const { kind } = intent;
  const change = { id, revision };
  const reasonRequired = kind !== 'cancelUpload' && kind !== 'delete';
  const action = kind === 'restoreDelivery' ? copy.restore : copy[kind];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (reasonRequired && !reason) return;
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
        return command.run((options) =>
          client.withdraw(
            { ...change, reason, publicationId: intent.release.id, publicationRevision: intent.release.revision },
            options,
          ),
        );
      case 'appeal':
        return command.run((options) => client.appeal({ ...change, reason }, options));
      case 'suspend':
      case 'restoreDelivery':
        return command.run((options) =>
          client.moderate(
            {
              ...change,
              reason,
              scope: intent.scope,
              suspended: intent.kind === 'suspend',
              ...(intent.scope === 'work' ? { workRevision: record.workRevision } : {}),
            },
            options,
          ),
        );
      case 'delete':
      case 'cancelUpload':
        return command.run(async (options) => {
          const result =
            intent.kind === 'delete' ? await client.erase(change, options) : await client.cancel(change, options);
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
        {intent.kind === 'suspend' && intent.scope === 'package' && (
          <p className="video-warning">{copy.suspendPackage}</p>
        )}
        {kind === 'delete' && <p className="video-warning">{copy.eraseWarning}</p>}
        {intent.kind === 'withdraw' && <Release release={intent.release} />}
        {'scope' in intent && intent.scope === 'work' && record.subjectId ? (
          <p className="video-row">
            {copy.work}
            <ResourceIdentifier full label={copy.work} value={record.subjectId} />
          </p>
        ) : (
          <p className="video-row">
            {copy.package}
            <ResourceIdentifier full label={copy.package} value={record.packageRevisionId} />
          </p>
        )}
        {digest && <code>{digest}</code>}
        {reasonRequired && (
          <label>
            {copy.reason}
            <Textarea
              required
              maxLength={2000}
              name="reason"
              onChange={(event) => {
                dirty.current = true;
                event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : copy.invalid);
              }}
            />
          </label>
        )}
        <div className="video-row">
          <Button
            type="submit"
            className="ui-control"
            variant={['delete', 'withdraw', 'suspend', 'cancelUpload'].includes(kind) ? 'destructive' : 'default'}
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

export function Management({
  record,
  command,
  managed,
}: {
  record: VideoSubmission;
  command: Command;
  managed: boolean;
}) {
  const { copy, locale, dirty } = useStudio();
  const [intent, show] = useState<Decision | ReleaseIntent>();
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
  function action(item: Decision | ReleaseIntent, label: string) {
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
  const approved =
    allowed.includes('publish') &&
    record.review === 'approved' &&
    record.digest &&
    record.subjectId &&
    !record.workSuspended &&
    !record.suspended;
  const ready = record.state === 'ready' && !!record.digest;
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
              {release.state === 'active' || release.state === 'scheduled'
                ? allowed.includes('withdraw') && action({ kind: 'withdraw', release }, copy.withdraw)
                : approved && action({ kind: 'restore', release }, copy.restore)}
            </div>
          ))}
        </section>
      )}
      <div className="video-row empty:hidden">
        {allowed.includes('cancel') && action({ kind: 'cancelUpload' }, copy.cancelUpload)}
        {allowed.includes('moderate') && (
          <>
            {action(
              { kind: record.suspended ? 'restoreDelivery' : 'suspend', scope: 'package' },
              (record.suspended ? copy.restore : copy.suspend) + ' · ' + copy.package,
            )}
            {record.subjectId &&
              action(
                { kind: record.workSuspended ? 'restoreDelivery' : 'suspend', scope: 'work' },
                (record.workSuspended ? copy.restore : copy.suspend) + ' · ' + copy.work,
              )}
          </>
        )}
        {allowed.includes('erase') && action({ kind: 'delete' }, copy.delete)}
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
          {isReleaseIntent(intent) ? (
            <Publication intent={intent} record={record} command={command} close={close} />
          ) : (
            <DecisionForm intent={intent} record={record} command={command} close={close} />
          )}
        </div>
      )}
    </div>
  );
}
