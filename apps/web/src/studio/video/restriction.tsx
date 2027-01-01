import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { VideoWorkScope } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Plus } from 'lucide-react';
import type { FormEvent } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { WorkLink, useWorkPreview } from './draft';
import { Reading, useCommand, useRead, useStudio, type Command, type VideoAddress } from './session';

export function Reason() {
  const { copy, dirty } = useStudio();
  return (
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
  );
}

/** Context and Realm establish access to the Subject. The restriction belongs to the work across all readings. */
export function useWorkPolicy(scope?: VideoWorkScope) {
  const { client } = useStudio();
  return useRead(scope && JSON.stringify(scope), async (signal) => {
    if (!scope) throw new Error('No work selected');
    const policy = await client.policy(scope, { signal });
    if (policy.subjectId !== scope.subjectId) throw new Error('Unexpected work');
    return { scope, policy };
  });
}

export function WorkRestriction({
  read,
  command,
  close,
}: {
  read: ReturnType<typeof useWorkPolicy>;
  command: Command;
  close: () => void;
}) {
  const { copy, client } = useStudio();
  const point = read.value;
  const restoring = point?.policy.workSuspended;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '');
    if (!point || !reason.trim()) return;
    const request = {
      ...point.scope,
      workRevision: point.policy.workRevision,
      suspended: !point.policy.workSuspended,
      reason,
    };
    command.run((options) => client.restrict(request, options));
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={command.locked} className="video-group">
        <Reading read={read} />
        {point && (
          <>
            <h2>{restoring ? copy.suspended : copy.noRestriction}</h2>
            <div className="video-row">
              {copy.work}
              <ResourceIdentifier full label={copy.work} value={point.scope.subjectId} />
              <span>
                {copy.revision} {point.policy.workRevision}
              </span>
            </div>
            <p>{restoring ? copy.restoreWork : copy.suspendWork}</p>
            <Reason />
          </>
        )}
        <div className="video-row">
          {point && (
            <Button type="submit" className="ui-control" variant={restoring ? 'default' : 'destructive'}>
              {copy.confirm} · {restoring ? copy.restore : copy.suspend} · {copy.work}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={close}>
            {copy.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function SelectedWork({
  subjectId,
  create,
  canCreate,
  back,
}: {
  subjectId: string;
  create: VideoAddress;
  canCreate: boolean;
  back: () => void;
}) {
  const { copy, go, client } = useStudio();
  const preview = useWorkPreview(subjectId);
  const read = useWorkPolicy({ subjectId, context: PAGE_GLOBAL_CONTEXT });
  const command = useCommand({
    reload: read.refresh,
    read,
    async inspect(signal) {
      const policy = await client.policy({ subjectId, context: PAGE_GLOBAL_CONTEXT }, { signal });
      if (policy.subjectId !== subjectId) throw new Error('Unexpected work');
      return (
        <p>
          {policy.workSuspended ? copy.suspended : copy.noRestriction} · {copy.revision} {policy.workRevision}
        </p>
      );
    },
  });
  return (
    <>
      <header className="video-group">
        <PageHeading ref={command.heading} tabIndex={-1}>
          {copy.workRestrictions}
        </PageHeading>
        <div className="video-row justify-between">
          <WorkLink id={subjectId} title={preview.value?.title} />
          {canCreate && (
            <Button type="button" variant="outline" disabled={command.locked} onClick={() => go(create)}>
              <Plus aria-hidden />
              {copy.new}
            </Button>
          )}
        </div>
      </header>
      {command.notice}
      <WorkRestriction read={read} command={command} close={back} />
    </>
  );
}
