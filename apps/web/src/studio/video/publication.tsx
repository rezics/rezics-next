import type { VideoPublication, VideoRequest, VideoSubmission } from '@rezics/definitions/video';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { RealmPicker, RealmName, type RealmChoice } from '../../community/realm-picker';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { Rights, WindowFields, WorkLink } from './draft';
import { dateInput, dateRange } from './format';
import { Pages } from './pages';
import { Reading, useRead, useStudio, type Command, type ReplacementReview } from './session';

export function Release({ release }: { release: VideoPublication }) {
  const { copy } = useStudio();
  return (
    <div className="video-group">
      <div className="video-row">
        <strong>{copy[release.audience]}</strong>
        <span>{copy[release.state]}</span>
        {release.featured && <span>{copy.featuredLabel}</span>}
        <ResourceIdentifier label={copy.release} value={release.id} />
        <span>
          {copy.revision} {release.revision}
        </span>
      </div>
      <div className="video-row video-muted">
        <span className="video-pair">
          {copy.context}{' '}
          {release.context === PAGE_GLOBAL_CONTEXT ? (
            copy.global
          ) : (
            <ResourceIdentifier label={copy.context} value={release.context} />
          )}
        </span>
        {release.realmId && (
          <span className="video-pair">
            {copy.realm}
            <ResourceIdentifier label={copy.realm} value={release.realmId} />
          </span>
        )}
        <span className="video-pair">
          {copy.package}
          <ResourceIdentifier label={copy.package} value={release.packageRevisionId} />
        </span>
      </div>
      <p className="video-muted">
        <time dateTime={release.startsAt}>{dateInput(release.startsAt).replace('T', ' ')}</time>
        {release.endsAt && (
          <>
            {' '}
            – <time dateTime={release.endsAt}>{dateInput(release.endsAt).replace('T', ' ')}</time>
          </>
        )}{' '}
        UTC
      </p>
      {release.realmId && <WorkLink id={release.subjectId} realmId={release.realmId} />}
    </div>
  );
}

// The publish response already reads the destination. Only the former package needs a second read.
export function ReplacementWindows({ record, review }: { record: VideoSubmission; review: ReplacementReview }) {
  const { client, copy } = useStudio();
  const { previous, known } = review;
  const source = useRead(previous.packageRevisionId, async (signal) => {
    const item = await client.read({ id: previous.packageRevisionId }, { signal });
    if (
      item.id !== previous.packageRevisionId ||
      item.packageRevisionId !== item.id ||
      item.subjectId !== previous.subjectId ||
      item.context !== previous.context
    )
      throw new Error('Unexpected source package');
    const release = item.publications.find((p) => p.id === previous.id && p.packageRevisionId === item.id);
    if (!release || release.revision <= previous.revision) throw new Error('Updated release unavailable');
    return release;
  });
  const matches = record.publications.filter(
    (p) =>
      !known.includes(p.id) &&
      p.packageRevisionId === record.id &&
      p.subjectId === previous.subjectId &&
      p.context === previous.context &&
      p.realmId === previous.realmId &&
      p.audience === previous.audience &&
      p.featured === previous.featured,
  );
  const next = matches.length === 1 ? matches[0] : null;
  return (
    <section className="video-columns" aria-label={copy.replace}>
      <div className="video-group">
        <h2>{copy.previousRelease}</h2>
        <Reading read={source} />
        {source.value && <Release release={source.value} />}
      </div>
      <div className="video-group">
        <h2>{copy.newRelease}</h2>
        {next ? <Release release={next} /> : <p role="alert">{copy.stale}</p>}
      </div>
    </section>
  );
}

function Replacement({ record, choose }: { record: VideoSubmission; choose: (release: VideoPublication) => void }) {
  const { client, copy } = useStudio();
  const subjectId = record.subjectId;
  if (!subjectId) return null;
  return (
    <Pages
      id={subjectId}
      label={copy.replace}
      read={async (cursor, signal) => {
        const page = await client.list({ queue: 'managed', subjectId, ...(cursor ? { cursor } : {}) }, { signal });
        const items = page.items.flatMap((item) =>
          item.publications
            .filter(
              (release) =>
                release.subjectId === subjectId &&
                release.context === record.context &&
                (!record.galleryStorage || (release.audience === 'public' && !release.realmId)) &&
                release.packageRevisionId !== record.packageRevisionId &&
                (release.state === 'active' || release.state === 'scheduled'),
            )
            .map((release) => ({ title: item.title, release })),
        );
        return { items, nextCursor: page.nextCursor };
      }}
    >
      {({ items: choices }) => {
        return choices.length ? (
          <ul className="divide-y">
            {choices.map(({ title, release }) => (
              <li key={release.id} className="video-group py-3">
                <bdi>{title}</bdi>
                <Release release={release} />
                <Button type="button" variant="outline" className="w-fit" onClick={() => choose(release)}>
                  {copy.replace}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p>{copy.noItems}</p>
        );
      }}
    </Pages>
  );
}

export type ReleaseIntent = { kind: 'publish' | 'replace' | 'restore'; release?: VideoPublication };

export function isReleaseIntent(intent: { kind: string }): intent is ReleaseIntent {
  return intent.kind === 'publish' || intent.kind === 'replace' || intent.kind === 'restore';
}

export function Publication({
  record,
  command,
  intent,
  close,
}: {
  record: VideoSubmission;
  command: Command;
  intent: ReleaseIntent;
  close: () => void;
}) {
  const { client, copy, dirty, accountId, realms, releaseRealm } = useStudio();
  const [realm, chooseRealm] = useState<RealmChoice | null>(null);
  const [selecting, editing] = useState(false);
  const [audience, chooseAudience] = useState<VideoPublication['audience']>(
    record.galleryStorage ? 'public' : 'members',
  );
  const [target, select] = useState(intent.release);
  const [invalid, fail] = useState(false);
  const [proposal, review] = useState<VideoRequest['publish']>();
  const confirmation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (proposal) confirmation.current?.focus();
  }, [proposal]);
  const { id, revision, digest, subjectId, context } = record;
  const realmId = target ? target.realmId : realm?.realmId;
  const scope = target?.audience ?? audience;
  const selected = useRead(realmId, (signal) => releaseRealm(realmId!, accountId, signal));
  const point = selected.value;
  const requiresRealm = context !== PAGE_GLOBAL_CONTEXT || scope === 'members';
  const mismatch = point && (point.viewer !== accountId || point.realmId !== realmId || point.contextId !== context);
  const protectedRealm = scope === 'public' && point?.visibility === 'protected';
  const outsideGallery = !!record.galleryStorage && (requiresRealm || !!realmId);
  const incomplete =
    outsideGallery || selecting || (requiresRealm && !realmId) || (!!realmId && !point) || !!mismatch || protectedRealm;
  if (!digest || !subjectId) return null;
  const replacing = intent.kind === 'replace';
  const label = copy[intent.kind];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!digest || !subjectId) return;
    const data = new FormData(event.currentTarget);
    const dates = dateRange(data, record.rights);
    if (incomplete || (realm && realm.viewer !== accountId)) return fail(true);
    if (!dates || (dates.endsAt && Date.parse(dates.endsAt) <= Date.now())) return fail(true);
    // Never resubmit a historic start as a new request to publish in the past.
    const start = dates.startsAt && Date.parse(dates.startsAt) > Date.now() ? dates.startsAt : undefined;
    fail(false);
    dirty.current = true;
    review({
      id,
      revision,
      digest,
      subjectId,
      context,
      audience: scope,
      ...(realmId ? { realmId } : {}),
      featured: replacing && target ? target.featured : data.has('featured'),
      ...(start ? { startsAt: start } : {}),
      ...(dates.endsAt ? { endsAt: dates.endsAt } : {}),
      ...(replacing && target ? { replace: { id: target.id, revision: target.revision } } : {}),
    });
  }
  return (
    <div className="video-stack">
      <h2>{label}</h2>
      {replacing && !target ? (
        <Replacement record={record} choose={select} />
      ) : (
        <>
          {target && (
            <div className="video-warning">
              <Release release={target} />
            </div>
          )}
          <form
            hidden={!!proposal}
            onSubmit={submit}
            onChange={() => {
              dirty.current = true;
            }}
          >
            <fieldset className="video-group" disabled={command.locked}>
              {record.galleryStorage && (
                <p>
                  {copy.global} · {copy.public} · {copy.gameGallery}
                </p>
              )}
              {!target && !record.galleryStorage && (
                <div className="video-columns">
                  <ChoiceField
                    label={copy.scope}
                    value={audience}
                    onValueChange={(value: VideoPublication['audience']) => {
                      dirty.current = true;
                      chooseAudience(value);
                    }}
                    items={[
                      { value: 'members', label: copy.members },
                      { value: 'public', label: copy.public },
                    ]}
                  />
                  <RealmPicker
                    source={realms}
                    viewer={accountId}
                    label={copy.realm}
                    value={realm}
                    onEditingChange={editing}
                    onValueChange={(next) => {
                      dirty.current = true;
                      chooseRealm(next);
                    }}
                  />
                </div>
              )}
              {context !== PAGE_GLOBAL_CONTEXT && (
                <p className="video-row">
                  {copy.context}
                  <ResourceIdentifier label={copy.context} value={context} full />
                </p>
              )}
              <Reading read={selected} />
              {requiresRealm && !realmId && (
                <p className="video-muted">{context === PAGE_GLOBAL_CONTEXT ? copy.realmRequired : copy.matchRealm}</p>
              )}
              {mismatch && <p role="alert">{copy.matchRealm}</p>}
              {!mismatch && protectedRealm && <p role="alert">{copy.publicRealm}</p>}
              <WindowFields rights={record.rights} />
              {!replacing && (
                <label className="video-option">
                  <input name="featured" type="checkbox" defaultChecked={target?.featured} />
                  {copy.featured}
                </label>
              )}
              {invalid && <p role="alert">{copy.invalid}</p>}
              <div className="video-row">
                <Button type="submit" disabled={incomplete} className="ui-control">
                  {copy.check}
                </Button>
                {replacing && target && (
                  <Button variant="outline" type="button" onClick={() => select(undefined)}>
                    {copy.back}
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
          {proposal && (
            <div className="video-group" ref={confirmation} tabIndex={-1}>
              <h3>
                <bdi>{record.title}</bdi>
              </h3>
              <WorkLink id={subjectId} realmId={proposal.realmId} />
              <p className="video-row">
                {copy.package}
                <ResourceIdentifier label={copy.package} value={record.packageRevisionId} />
                {copy.timeline}
                <ResourceIdentifier label={copy.timeline} value={record.timelineId} />
              </p>
              <code>{digest}</code>
              <dl className="video-facts">
                <dt>{copy.scope}</dt>
                <dd>
                  <strong>{copy[proposal.audience]}</strong>
                </dd>
                {proposal.realmId && (
                  <>
                    <dt>{copy.realm}</dt>
                    <dd>
                      {point && <RealmName choice={point} />}
                      <ResourceIdentifier label={copy.realm} value={proposal.realmId} full />
                    </dd>
                  </>
                )}
                <dt>{copy.featuredLabel}</dt>
                <dd>{proposal.featured ? copy.yes : copy.no}</dd>
                <dt>{copy.starts} · UTC</dt>
                <dd>{proposal.startsAt ? dateInput(proposal.startsAt).replace('T', ' ') : copy.now}</dd>
                {proposal.endsAt && (
                  <>
                    <dt>{copy.ends} · UTC</dt>
                    <dd>{dateInput(proposal.endsAt).replace('T', ' ')}</dd>
                  </>
                )}
              </dl>
              <Rights draft={record} />
              <div className="video-row">
                <Button
                  type="button"
                  disabled={command.locked}
                  onClick={() =>
                    proposal.replace && target
                      ? command.replaceRelease((options) => client.publish(proposal, options), target, record)
                      : command.run((options) => client.publish(proposal, options))
                  }
                >
                  {proposal.startsAt ? copy.schedule : label}
                </Button>
                <Button type="button" variant="outline" disabled={command.locked} onClick={() => review(undefined)}>
                  {copy.back}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <Button type="button" className="w-fit" variant="ghost" disabled={command.locked} onClick={close}>
        {copy.cancel}
      </Button>
    </div>
  );
}
