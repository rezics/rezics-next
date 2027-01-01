import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { VideoCapabilities, VideoOccurrence, VideoQueue, VideoSubmission } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ChevronRight, Film, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { videoCopy } from './copy';
import { DraftForm, Rights, WorkLink, WorkPicker } from './draft';
import { SelectedWork } from './restriction';
import { elapsed } from './format';
import { first, Pages } from './pages';
import { ReplacementWindows } from './publication';
import { Management } from './management';
import { GalleryReceipt, useGallery } from './gallery';
import { Reading, Session, useCommand, useRead, useStudio, type Studio, type VideoAddress } from './session';
import { Source, Tracks } from './source';
import { SaveMaster, Transfer, useTransfer } from './transfer';
import './studio.css';

export type VideoVisitProps = Pick<Studio, 'accountId' | 'locale' | 'current' | 'go'> & { address: VideoAddress };
export function VideoStudio({ address, ...studio }: VideoVisitProps & Omit<Studio, 'copy'>) {
  return (
    <Session.Provider value={{ ...studio, copy: videoCopy(studio.locale) }}>
      <div className="video-studio">
        <Workspace address={address} />
      </div>
    </Session.Provider>
  );
}

type Suggestion = { id: string; work: string; occurrence: VideoOccurrence };
type Suggest = (offer: Suggestion) => void;

function Workspace({ address }: { address: VideoAddress }) {
  const { client, accountId, copy, go } = useStudio();
  const access = useRead(accountId, async (signal) => {
    const result = await client.capabilities({}, { signal });
    if (result.accountId !== accountId) throw new Error('Video Studio account changed');
    return result;
  });
  const [last, remember] = useState({ queue: address.queue, position: first() });
  // A declined offer can be reconsidered in this visit without storing it as consent.
  const [suggestion, suggest] = useState<Suggestion>();
  const grants = access.value;
  const queue = address.queue ?? grants?.queues[0];
  const back = () => go(queue ? { queue } : {});
  const detail = address.submissionId;

  if (!grants)
    return (
      <>
        <PageHeading>{copy.title}</PageHeading>
        <Reading read={access} />
      </>
    );
  const canCreate = grants.actions.includes('create');
  const canModerate = grants.actions.includes('moderate');
  if (detail || address.create || address.subjectId)
    return (
      <div
        key={JSON.stringify([detail, address.subjectId, address.galleryId, address.statementId])}
        className="video-stack"
      >
        <Button type="button" className="ui-control w-fit" variant="ghost" onClick={back}>
          <ArrowLeft aria-hidden />
          {queue ? copy.queues[queue] : copy.title}
        </Button>
        {detail ? (
          <Submission id={detail} grants={grants} suggestion={suggestion} suggest={suggest} />
        ) : canModerate && address.subjectId && !address.create ? (
          <SelectedWork
            subjectId={address.subjectId}
            create={{ ...address, create: '1', ...(queue ? { queue } : {}) }}
            canCreate={canCreate}
            back={back}
          />
        ) : canCreate ? (
          <NewDraft address={address} master={grants.actions.includes('master')} back={back} suggest={suggest} />
        ) : (
          <p role="alert">{copy.noAccess}</p>
        )}
      </div>
    );
  return (
    <div className="video-stack">
      <header className="video-row justify-between">
        <PageHeading>{copy.title}</PageHeading>
        {canCreate && (
          <Button type="button" className="ui-control" onClick={() => go({ create: '1', ...(queue ? { queue } : {}) })}>
            <Plus aria-hidden />
            {copy.new}
          </Button>
        )}
      </header>
      {canModerate && (
        <DisclosureSection label={copy.workRestrictions}>
          <WorkPicker choose={({ id }) => go({ subjectId: id, ...(queue ? { queue } : {}) })} />
        </DisclosureSection>
      )}
      {grants.queues.length > 1 && (
        <nav aria-label={copy.title} className="video-queues">
          {grants.queues.map((key) => (
            <Button
              key={key}
              type="button"
              variant="ghost"
              aria-current={queue === key ? 'page' : undefined}
              onClick={() => {
                remember({ queue: key, position: first() });
                go({ queue: key });
              }}
            >
              {copy.queues[key]}
            </Button>
          ))}
        </nav>
      )}
      {queue && grants.queues.includes(queue) ? (
        <Pages
          key={queue}
          id={queue}
          label={copy.queues[queue]}
          position={last.queue === queue ? last.position : first()}
          move={(position) => remember({ queue, position })}
          read={(cursor, signal) => client.list({ queue, ...(cursor ? { cursor } : {}) }, { signal })}
        >
          {(page) => <Queue queue={queue} items={page.items} />}
        </Pages>
      ) : (!canCreate && !canModerate) || queue ? (
        <p role="alert">{copy.noAccess}</p>
      ) : null}
    </div>
  );
}

function Status({ record }: { record: VideoSubmission }) {
  const { copy } = useStudio();
  const state =
    record.workSuspended || record.suspended
      ? copy.suspended
      : record.state === 'uploading'
        ? copy.transferOpen
        : record.state === 'ready'
          ? copy[record.review]
          : copy[record.state];
  return (
    <span className="video-state">
      <span>{state}</span>
      {record.workSuspended && <> · {copy.work}</>}
      {record.suspended && <> · {copy.package}</>}
    </span>
  );
}

function Queue({ items, queue }: { items: VideoSubmission[]; queue: VideoQueue }) {
  const { copy, go, locale } = useStudio();
  if (!items.length) return <p className="video-muted py-6">{copy.noItems}</p>;
  return (
    <ol className="divide-y">
      {items.map((record) => (
        <li className="video-row-entry" key={record.id}>
          <Film className="size-5 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <button type="button" className="video-open" onClick={() => go({ submissionId: record.id, queue })}>
              <bdi>{record.title}</bdi>
              <ChevronRight className="size-4 shrink-0" aria-hidden />
            </button>
            <div className="video-row video-muted">
              {record.plan && <time>{elapsed(record.plan.durationMs)}</time>}
              <time dateTime={record.updatedAt}>
                {new Date(record.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
              <ResourceIdentifier
                label={copy.package}
                value={record.packageRevisionId}
                peers={items.map((row) => row.packageRevisionId)}
                locale={locale}
              />
            </div>
          </div>
          <div className="video-row">
            <Status record={record} />
            {record.publications.some((release) => release.state === 'active') && (
              <span className="video-muted">· {copy.active}</span>
            )}
            {record.publications.some((release) => release.state === 'scheduled') && (
              <span className="video-muted">· {copy.scheduled}</span>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function NewDraft({
  address,
  master,
  back,
  suggest,
}: {
  address: VideoAddress;
  master: boolean;
  back: () => void;
  suggest: Suggest;
}) {
  const { go, copy } = useStudio();
  const occurrence =
    address.galleryId && address.statementId
      ? { subjectId: address.galleryId, statementId: address.statementId }
      : undefined;
  const command = useCommand(back, (record) => {
    if (occurrence && record.subjectId && record.subjectId === address.subjectId)
      suggest({ id: record.id, work: record.subjectId, occurrence });
    go({ submissionId: record.id, ...(address.queue ? { queue: address.queue } : {}) }, true);
  });
  return (
    <>
      <PageHeading>{copy.new}</PageHeading>
      {command.notice}
      <DraftForm command={command} subjectId={address.subjectId} occurrence={occurrence} master={master} close={back} />
    </>
  );
}

function Submission({
  id,
  grants,
  suggestion,
  suggest,
}: {
  id: string;
  grants: VideoCapabilities;
  suggestion: Suggestion | undefined;
  suggest: Suggest;
}) {
  const { client, copy, locale, dirty, go } = useStudio();
  const [editing, edit] = useState(false);
  const read = useRead(id, async (signal) => {
    const record = await client.read({ id }, { signal });
    if (record.id !== id || record.packageRevisionId !== id) throw new Error('Unexpected package');
    return record;
  });
  const record = read.value;
  const gallery = useGallery(
    editing ? undefined : record?.galleryStorage,
    record?.state === 'draft' && record.actions.includes('start') ? record.subjectId : undefined,
  );
  function apply(next: VideoSubmission) {
    edit(false);
    if (next.id !== id || next.packageRevisionId !== id) read.refresh();
    else read.replace(next);
  }
  const command = useCommand(() => {
    edit(false);
    read.refresh();
  }, apply);
  const transfer = useTransfer(id, record, command, apply);
  useEffect(() => {
    if (record?.state !== 'verifying' || command.locked || editing) return;
    // Only observe this submission. A page in the background can refresh on return.
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') read.refresh();
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [record, command.locked, editing]);
  if (!record)
    return (
      <>
        <PageHeading>{copy.title}</PageHeading>
        <Reading read={read} />
      </>
    );
  if (command.needsRead)
    return (
      <>
        <PageHeading>
          <bdi>{record.title}</bdi>
        </PageHeading>
        <div className="video-row">
          {copy.package}
          <ResourceIdentifier value={record.packageRevisionId} label={copy.package} locale={locale} />
        </div>
        {command.notice}
      </>
    );
  const locked = command.locked || transfer.active;
  function leaveEditor() {
    if (dirty.current && !window.confirm(copy.leave)) return false;
    dirty.current = false;
    command.clear();
    return true;
  }
  const retry = grants.actions.includes('create') && ['uploading', 'failed'].includes(record.state);
  return (
    <>
      <header className="video-group">
        <div className="video-row justify-between">
          <PageHeading>
            <bdi>{record.title}</bdi>
          </PageHeading>
          <Status record={record} />
        </div>
        <div className="video-row">
          {!editing &&
            record.subjectId &&
            (record.context === PAGE_GLOBAL_CONTEXT && !record.publications.some((item) => item.realmId) ? (
              <WorkLink id={record.subjectId} />
            ) : (
              <span className="video-pair">
                {copy.subject}
                <ResourceIdentifier value={record.subjectId} label={copy.subjectId} />
              </span>
            ))}
          <span className="video-muted">{copy.package}</span>
          <ResourceIdentifier value={record.packageRevisionId} label={copy.package} locale={locale} />
          {!editing && record.state !== 'ready' && record.subjectId && (
            <span className="video-pair">
              {copy.timeline} <ResourceIdentifier value={record.timelineId} label={copy.timeline} locale={locale} />
            </span>
          )}
          {!editing && record.actions.includes('edit') && (
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() => {
                if (!leaveEditor()) return;
                if (record.state === 'draft' && record.galleryStorage && record.subjectId)
                  suggest({ id, work: record.subjectId, occurrence: record.galleryStorage });
                edit(true);
              }}
            >
              {copy.edit}
            </Button>
          )}
          {!editing && (
            <Button
              variant="ghost"
              type="button"
              className="ms-auto"
              disabled={locked}
              onClick={() => {
                if (leaveEditor()) {
                  transfer.clearIssue();
                  read.refresh();
                }
              }}
            >
              <RefreshCw aria-hidden />
              {copy.refresh}
            </Button>
          )}
        </div>
      </header>
      {command.notice}
      {command.replacement && <ReplacementWindows review={command.replacement} record={record} />}
      {record.galleryStorage && !editing && <GalleryReceipt record={record} gallery={gallery} />}
      {!record.subjectId && !editing && <p className="video-warning">{copy.linkFirst}</p>}
      {editing ? (
        <DraftForm
          key={record.revision}
          command={command}
          master={grants.actions.includes('master')}
          record={record}
          subjectId={record.subjectId}
          occurrence={suggestion?.id === id && suggestion.work === record.subjectId ? suggestion.occurrence : undefined}
          close={() => {
            dirty.current = false;
            edit(false);
            command.clear();
          }}
        />
      ) : (
        <>
          {record.state === 'draft' && record.actions.includes('start') && (
            <Source record={record} command={command} start={transfer.start} />
          )}
          {['uploading', 'verifying', 'failed'].includes(record.state) && (
            <Transfer record={record} transfer={transfer} locked={locked} />
          )}
          {retry && !transfer.active && (!transfer.complete || record.state !== 'uploading') && (
            <Button
              type="button"
              className="ui-control w-fit"
              variant="outline"
              disabled={locked}
              onClick={() =>
                go({
                  create: '1',
                  ...(record.subjectId ? { subjectId: record.subjectId } : {}),
                  ...(record.galleryStorage && {
                    galleryId: record.galleryStorage.subjectId,
                    statementId: record.galleryStorage.statementId,
                  }),
                })
              }
            >
              {copy.restart}
            </Button>
          )}
          <div className="divide-y border-y">
            <DisclosureSection label={copy.rights} open={record.state === 'ready' && record.actions.includes('review')}>
              <Rights draft={record} />
            </DisclosureSection>
            {record.plan && (
              <DisclosureSection label={copy.package} hint={<time>{elapsed(record.plan.durationMs)}</time>}>
                <Tracks plan={record.plan} showDuration={false} />
              </DisclosureSection>
            )}
          </div>
          {record.state === 'ready' && <SaveMaster key={record.revision} record={record} />}
          {!transfer.active && (
            <Management
              key={record.revision + '-' + record.workRevision}
              record={record}
              command={command}
              managed={grants.queues.includes('managed')}
              galleryTitle={gallery.read.value?.title}
              canModerate={grants.actions.includes('moderate')}
            />
          )}
        </>
      )}
    </>
  );
}
