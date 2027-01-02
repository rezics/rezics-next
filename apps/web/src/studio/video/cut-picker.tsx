import type { VideoTrack, VideoWorkScope } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { availableCuts, type Cut, type CutChoice } from './cuts';
import { elapsed, uuid, uuidValue } from './format';
import { Pages } from './pages';
import { useStudio } from './session';

function TrackEvidence({ tracks }: { tracks: VideoTrack[] }) {
  const { copy } = useStudio();
  const languages = new Map<string, Set<string>>();
  for (const track of tracks) {
    const kind =
      track.kind === 'subtitle'
        ? track.captions
          ? copy.captions
          : copy.subtitles
        : track.kind === 'audio' || track.kind === 'muxed'
          ? copy.audio
          : undefined;
    if (!kind) continue;
    const details = [track.language, track.label !== track.language && track.label].filter(Boolean).join(' · ');
    const values = languages.get(kind) ?? new Set<string>();
    if (details) values.add(details);
    languages.set(kind, values);
  }
  return [...languages].map(([label, values]) => (
    <span key={label}>
      {label} <bdi>{[...values].join(', ')}</bdi>
    </span>
  ));
}

function Evidence({ cut }: { cut: Cut }) {
  const { copy } = useStudio();
  return (
    <div className="video-group">
      <div className="video-row">
        <strong>{copy.timeline}</strong>
        <ResourceIdentifier full label={copy.timeline} value={cut.timelineId} />
      </div>
      {cut.external.map(({ source, statement }) => (
        <div key={statement.statementId}>
          <div className="video-row">
            <strong>
              <bdi>{source.provider === 'youtube' ? 'YouTube · ' + source.id : new URL(source.href).hostname}</bdi>
            </strong>
            {statement.edition && <bdi>{statement.edition}</bdi>}
            {statement.official && <span>{copy.official}</span>}
          </div>
          <div className="video-row video-muted">
            <span className="video-pair">
              {copy.statement}
              <ResourceIdentifier
                label={copy.statement}
                value={statement.statementId}
                peers={cut.external.map((item) => item.statement.statementId)}
              />
            </span>
            {!!statement.audio?.length && (
              <span>
                {copy.audio} <bdi>{statement.audio.join(', ')}</bdi>
              </span>
            )}
            {!!statement.subtitles?.length && (
              <span>
                {copy.subtitles} <bdi>{statement.subtitles.join(', ')}</bdi>
              </span>
            )}
          </div>
        </div>
      ))}
      {cut.hosted.map((source) => (
        <div key={source.publicationId}>
          <div className="video-row">
            <strong>REZICS</strong>
            <bdi>{source.label}</bdi>
            <time>{elapsed(source.durationMs)}</time>
          </div>
          <div className="video-row video-muted">
            <span className="video-pair">
              {copy.package}
              <ResourceIdentifier
                label={copy.package}
                value={source.packageRevisionId}
                peers={cut.hosted.map((item) => item.packageRevisionId)}
              />
            </span>
            <span className="video-pair">
              {copy.release}
              <ResourceIdentifier
                label={copy.release}
                value={source.publicationId}
                peers={cut.hosted.map((item) => item.publicationId)}
              />
            </span>
            <TrackEvidence tracks={source.tracks} />
          </div>
        </div>
      ))}
    </div>
  );
}

function CutBrowser({ scope, exact, choose }: { scope: VideoWorkScope; exact?: string; choose?: (cut: Cut) => void }) {
  const { copy, client } = useStudio();
  const { subjectId, context } = scope;
  const key = JSON.stringify([subjectId, context, exact]);
  return (
    <Pages
      key={key}
      id={key}
      label={copy.findCuts}
      read={async (cursor, signal) => {
        const result = await client.resolve(
          {
            reference: { subjectId, ...(exact ? { timelineId: exact } : {}) },
            context,
            use: 'watch',
            ...(cursor ? { cursor } : {}),
          },
          { signal },
        );
        return {
          items: availableCuts(result, subjectId, exact),
          nextCursor: result.blocked ? null : result.nextCursor,
          blocked: result.blocked,
        };
      }}
    >
      {({ items: cuts, blocked }) =>
        cuts.length ? (
          <ul className="divide-y border-y">
            {cuts.map((cut) => (
              <li className="video-group py-3" key={cut.timelineId}>
                <Evidence cut={cut} />
                {choose && (
                  <Button type="button" className="ui-control" variant="outline" onClick={() => choose(cut)}>
                    {copy.selectCut}
                    <span className="sr-only"> {cut.timelineId}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="video-muted">
            {blocked ? copy.cutUnavailable : copy.noCuts}
          </p>
        )
      }
    </Pages>
  );
}

export function ReviewCut({ scope, timelineId }: { scope: VideoWorkScope; timelineId: string }) {
  const { copy } = useStudio();
  const [open, show] = useState(false);
  return (
    <div className="video-group">
      <p className="video-muted">{copy.reviewCut}</p>
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => show(!open)}>
        {open ? copy.close : copy.compareCut}
      </Button>
      {open && <CutBrowser scope={scope} exact={timelineId} />}
    </div>
  );
}

export function CutPicker({
  scope,
  current,
  choice,
  change,
}: {
  scope: VideoWorkScope;
  current: string | undefined;
  choice: CutChoice;
  change: (next: CutChoice) => void;
}) {
  const { copy } = useStudio();
  const group = useId();
  const confirm = useRef<HTMLInputElement>(null);
  const selected = choice.kind === 'browse' ? choice.cut : undefined;
  useEffect(() => {
    if (selected) confirm.current?.focus();
  }, [selected]);
  function radio(next: CutChoice, label: string) {
    return (
      <label className="video-option">
        <input type="radio" name={group} checked={choice.kind === next.kind} onChange={() => change(next)} />
        {label}
      </label>
    );
  }
  return (
    <fieldset className="video-group">
      <legend>{copy.cut}</legend>
      <div className="video-row">
        {current && radio({ kind: 'saved', id: current }, copy.keepCut)}
        {radio({ kind: 'new' }, copy.newCut)}
        {radio({ kind: 'browse' }, copy.findCuts)}
        {radio({ kind: 'manual', id: '' }, copy.manualCut)}
      </div>
      {choice.kind === 'saved' && (
        <div className="video-row">
          {copy.timeline}
          <ResourceIdentifier full value={choice.id} label={copy.timeline} />
        </div>
      )}
      {choice.kind === 'manual' && (
        <label>
          {copy.timeline} (UUID)
          <Input
            required
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!choice.id && !uuidValue.test(choice.id)}
            pattern={uuid}
            value={choice.id}
            onChange={(event) => change({ kind: 'manual', id: event.currentTarget.value.trim().toLowerCase() })}
          />
        </label>
      )}
      {choice.kind === 'browse' && !selected && (
        <CutBrowser scope={scope} choose={(cut) => change({ kind: 'browse', cut })} />
      )}
      {selected && (
        <>
          <Evidence cut={selected} />
          <Button type="button" variant="outline" onClick={() => change({ kind: 'browse' })}>
            {copy.findCuts}
          </Button>
        </>
      )}
      <p className="video-muted">{copy.reuse}</p>
      {((choice.kind === 'browse' && selected) || (choice.kind === 'manual' && uuidValue.test(choice.id))) && (
        <label className="video-option">
          <input
            type="checkbox"
            ref={confirm}
            required
            checked={!!choice.confirmed}
            onChange={(event) => change({ ...choice, confirmed: event.currentTarget.checked })}
          />
          {copy.confirmCut}
        </label>
      )}
    </fieldset>
  );
}
