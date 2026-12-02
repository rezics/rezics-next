import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { GeoPlaceBoundaryCandidate } from '@rezics/geo-contract';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { requestLanguages } from '../../kernel/languages';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { externalGeoHref } from './model';
import {
  geoReviewId,
  type GeoReviewAdoption,
  type GeoReviewCandidate,
  type GeoReviewPort,
  type GeoReviewReceipt,
  type GeoReviewSearch,
} from './review-model';

type Props = {
  search: GeoReviewSearch;
  port: GeoReviewPort;
  onTarget(search: GeoReviewSearch): void;
  onDenied(): void;
};
type Read = Awaited<ReturnType<GeoReviewPort['read']>>;
type BoundaryRead = Awaited<ReturnType<GeoReviewPort['readBoundary']>>;
type Selection = { input: GeoReviewAdoption; idempotencyKey: string };
type Command =
  | { state: 'confirm' | 'sending' | 'uncertain'; selection: Selection }
  | { state: 'recorded'; receipt: GeoReviewReceipt }
  | { state: 'conflict' | 'invalid' };

export function GeoReview({ search, port, onTarget, onDenied }: Props) {
  const [read, setRead] = useState<Read>();
  const [busy, setBusy] = useState(false);
  const [invalidTarget, setInvalidTarget] = useState(false);
  const [loadRevision, setLoadRevision] = useState(0);
  const subjectId = search.subject;
  const candidateId = search.candidate;

  useEffect(() => {
    if (!subjectId || !candidateId) return;
    const request = new AbortController();
    const { signal } = request;
    void port
      .read({ subjectId, candidateId }, signal)
      .then((reply) => {
        if (signal.aborted) return;
        if (reply.state === 'denied') onDenied();
        setRead(
          reply.state === 'ready' && (reply.data.subjectId !== subjectId || reply.data.candidateId !== candidateId)
            ? { state: 'unavailable' }
            : reply,
        );
      })
      .catch(() => {
        if (!signal.aborted) setRead({ state: 'unavailable' });
      });
    return () => request.abort();
  }, [candidateId, loadRevision, onDenied, port, subjectId]);

  const reload = () => {
    setRead(undefined);
    setLoadRevision((value) => value + 1);
  };
  const retire = () => {
    setRead({ state: 'denied' });
    setBusy(false);
    onDenied();
  };
  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const nextSubject = geoReviewId(form.get('subject'));
    const nextCandidate = geoReviewId(form.get('candidate'));
    if (!nextSubject || !nextCandidate) {
      setInvalidTarget(true);
      return;
    }
    setInvalidTarget(false);
    if (subjectId === nextSubject && candidateId === nextCandidate) reload();
    else onTarget({ subject: nextSubject, candidate: nextCandidate });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form onSubmit={open} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 basis-56 gap-1 text-sm">
          {m.geography_review_subject()}
          <Input
            name="subject"
            type="text"
            defaultValue={subjectId}
            maxLength={36}
            autoComplete="off"
            required
            disabled={busy}
          />
        </label>
        <label className="grid min-w-0 basis-56 gap-1 text-sm">
          {m.geography_review_candidate()}
          <Input
            name="candidate"
            type="text"
            defaultValue={candidateId}
            maxLength={36}
            autoComplete="off"
            required
            disabled={busy}
          />
        </label>
        <Button type="submit" variant="outline" disabled={busy}>
          {m.geography_review_open()}
        </Button>
        {invalidTarget && (
          <p role="status" className="basis-full text-sm">
            {m.geography_review_invalid_ids()}
          </p>
        )}
      </form>
      {subjectId && candidateId && !read && <p role="status">{m.access_loading()}</p>}
      {read?.state === 'missing' && <p role="status">{m.geography_review_missing()}</p>}
      {read?.state === 'denied' && <p role="status">{m.geography_access_denied()}</p>}
      {read?.state === 'unavailable' && (
        <div className="space-y-2">
          <p role="status">{m.geography_review_read_failed()}</p>
          <Button type="button" variant="outline" onClick={reload}>
            {m.geography_retry()}
          </Button>
        </div>
      )}
      {read?.state === 'ready' && (
        <CandidateReview candidate={read.data} port={port} onDenied={retire} onReload={reload} onBusy={setBusy} />
      )}
    </div>
  );
}

function CandidateReview({
  candidate,
  port,
  onDenied,
  onReload,
  onBusy,
}: {
  candidate: GeoReviewCandidate;
  port: GeoReviewPort;
  onDenied(): void;
  onReload(): void;
  onBusy(busy: boolean): void;
}) {
  const [command, setCommand] = useState<Command>();
  const [invalid, setInvalid] = useState(false);
  const [boundary, setBoundary] = useState<BoundaryRead | { state: 'loading' | 'invalid' }>();
  const boundaryRequest = useRef<AbortController>(undefined);
  const pending = useRef<AbortController>(undefined);
  const confirmation = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const edited = useRef(false);
  const { snapshot, subjectId, candidateId, currentVersionId } = candidate;
  const source = externalGeoHref(snapshot.citation);
  const primaryNames = snapshot.names.filter((name) => name.kind === 'primary');
  const label =
    requestLanguages(getLocale())
      .map((language) => primaryNames.find((name) => name.language === language))
      .find((name) => name !== undefined) ?? primaryNames[0];
  useEffect(
    () => () => {
      boundaryRequest.current?.abort();
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (command?.state === 'confirm' || command?.state === 'uncertain') confirmation.current?.focus();
    if (!command && edited.current) {
      edited.current = false;
      reviewButton.current?.focus();
    }
  }, [command]);

  function clearBoundary() {
    boundaryRequest.current?.abort();
    setBoundary(undefined);
  }

  async function inspectBoundary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (command) return;
    clearBoundary();
    const boundaryCandidateId = geoReviewId(new FormData(event.currentTarget).get('boundary'));
    if (!boundaryCandidateId) {
      setBoundary({ state: 'invalid' });
      return;
    }
    const controller = new AbortController();
    boundaryRequest.current = controller;
    setBoundary({ state: 'loading' });
    try {
      const reply = await port.readBoundary({ subjectId, boundaryCandidateId }, controller.signal);
      if (controller.signal.aborted) return;
      if (reply.state === 'denied') onDenied();
      else if (
        reply.state === 'ready' &&
        (reply.data.subjectId !== subjectId || reply.data.boundaryCandidateId !== boundaryCandidateId)
      )
        setBoundary({ state: 'unavailable' });
      else setBoundary(reply);
    } catch {
      if (!controller.signal.aborted) setBoundary({ state: 'unavailable' });
    } finally {
      if (boundaryRequest.current === controller) boundaryRequest.current = undefined;
    }
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (command) return;
    const form = new FormData(event.currentTarget);
    const choice = form.get('geometry');
    let geometry: GeoReviewAdoption['geometry'];
    if (choice === 'none') geometry = null;
    else if (choice === 'boundary' && boundary?.state === 'ready') {
      geometry = { boundaryCandidateId: boundary.data.boundaryCandidateId };
    } else if (typeof choice === 'string' && snapshot.points.some((point) => point.claimId === choice)) {
      geometry = { claimId: choice };
    } else {
      setInvalid(true);
      return;
    }
    const previous = form.get('previous-source');
    const previousSourceSubjectId = geoReviewId(previous);
    const parents: GeoReviewAdoption['parents'] = [];
    for (const parent of snapshot.parents) {
      const written = form.get(parent.claimId);
      if (written === '') continue;
      const parentId = geoReviewId(written);
      if (!parentId || parentId === subjectId || parents.some((item) => item.subjectId === parentId)) {
        setInvalid(true);
        return;
      }
      parents.push({ subjectId: parentId, claimId: parent.claimId });
    }
    if (previous !== '' && (!previousSourceSubjectId || previousSourceSubjectId === subjectId)) {
      setInvalid(true);
      return;
    }
    if (boundary?.state === 'loading') clearBoundary();
    setInvalid(false);
    setCommand({
      state: 'confirm',
      selection: {
        idempotencyKey: crypto.randomUUID(),
        input: {
          subjectId,
          candidateId,
          expectedVersionId: currentVersionId,
          ...(previousSourceSubjectId ? { previousSourceSubjectId } : {}),
          parents,
          geometry,
        },
      },
    });
    onBusy(true);
  }

  async function record(selection: Selection) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setCommand({ state: 'sending', selection });
    try {
      const reply = await port.adopt(selection.input, selection.idempotencyKey, controller.signal);
      if (controller.signal.aborted) return;
      if (reply.state === 'denied') onDenied();
      else if (reply.state === 'ready' && reply.data.subjectId === subjectId) {
        setCommand({ state: 'recorded', receipt: reply.data });
        onBusy(false);
      } else if (reply.state === 'conflict' || reply.state === 'invalid') {
        setCommand({ state: reply.state });
        onBusy(false);
      } else setCommand({ state: 'uncertain', selection });
    } catch {
      if (!controller.signal.aborted) setCommand({ state: 'uncertain', selection });
    } finally {
      if (pending.current === controller) pending.current = undefined;
    }
  }

  const confirm = command?.state === 'confirm' || command?.state === 'uncertain';
  return (
    <section aria-labelledby="geo-candidate-heading" className="space-y-4 border-t border-border pt-4">
      <h2 id="geo-candidate-heading" className="text-lg font-semibold" lang={label?.language}>
        {label?.value ?? m.geography_review_candidate()}
      </h2>
      <dl className="space-y-2 text-sm">
        {snapshot.names.some((name) => name !== label) && (
          <div>
            <dt className="font-medium">{m.showcase_people_names()}</dt>
            <dd>
              <ul>
                {snapshot.names.map(
                  (name, index) =>
                    name !== label && (
                      <li key={index} lang={name.language}>
                        {name.value}
                      </li>
                    ),
                )}
              </ul>
            </dd>
          </div>
        )}
        {snapshot.address && (
          <div>
            <dt className="font-medium">{m.geography_review_address()}</dt>
            <dd>
              {snapshot.address.lines.map((line, index) => (
                <div key={index} lang={line.language}>
                  {line.value}
                </div>
              ))}
              {snapshot.address.postalCode}
            </dd>
          </div>
        )}
        <div>
          <dt className="font-medium">{m.geography_sources()}</dt>
          <dd>
            {source ? (
              <a href={source} rel="noreferrer" className="underline underline-offset-4">
                Wikidata {snapshot.source.external_id} · {snapshot.source.record_revision}
              </a>
            ) : (
              <span>
                Wikidata {snapshot.source.external_id} · {snapshot.source.record_revision}
              </span>
            )}
          </dd>
        </div>
        {currentVersionId && (
          <div>
            <dt className="font-medium">{m.geography_review_current_version()}</dt>
            <dd>
              <code className="break-all">{currentVersionId}</code>
            </dd>
          </div>
        )}
      </dl>
      <form onSubmit={(event) => void inspectBoundary(event)} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 basis-64 gap-1 text-sm">
          {m.geography_review_boundary_candidate()}
          <Input
            name="boundary"
            maxLength={36}
            autoComplete="off"
            required
            disabled={command !== undefined}
            onChange={clearBoundary}
          />
        </label>
        <Button type="submit" variant="outline" disabled={command !== undefined || boundary?.state === 'loading'}>
          {m.geography_review_boundary_open()}
        </Button>
      </form>
      {boundary?.state === 'loading' && <p role="status">{m.access_loading()}</p>}
      {boundary?.state === 'invalid' && <p role="status">{m.geography_review_invalid_ids()}</p>}
      {boundary?.state === 'missing' && <p role="status">{m.geography_review_boundary_missing()}</p>}
      {boundary?.state === 'unavailable' && <p role="status">{m.geography_review_read_failed()}</p>}
      {boundary?.state === 'ready' && <BoundaryEvidence candidate={boundary.data} />}
      <form onSubmit={prepare} className="space-y-3">
        <fieldset disabled={command !== undefined} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="font-medium">{m.geography_review_geometry()}</legend>
            {snapshot.points.map((point) => (
              <label key={point.claimId} className="flex min-h-10 items-center gap-2 text-sm">
                <input type="radio" name="geometry" value={point.claimId} required />
                <span>
                  <code dir="ltr">{point.coordinates.join(', ')}</code>
                  {point.accuracyMeters !== null && (
                    <span> · {m.geography_review_accuracy({ meters: String(point.accuracyMeters) })}</span>
                  )}
                  <code className="block break-all text-xs text-muted-foreground">{point.claimId}</code>
                </span>
              </label>
            ))}
            {boundary?.state === 'ready' && (
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="radio" name="geometry" value="boundary" required />
                {m.geography_review_boundary()}
              </label>
            )}
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="radio" name="geometry" value="none" required />
              {m.geography_review_no_geometry()}
            </label>
          </fieldset>
          {snapshot.parents.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="font-medium">{m.geography_review_parents()}</legend>
              <p className="text-sm text-muted-foreground">{m.geography_review_parent_help()}</p>
              {snapshot.parents.map((parent) => (
                <label key={parent.claimId} className="grid max-w-md gap-1 text-sm">
                  {m.geography_review_parent({ externalId: parent.externalId })}
                  <code className="break-all text-xs text-muted-foreground">{parent.claimId}</code>
                  <Input name={parent.claimId} maxLength={36} autoComplete="off" />
                </label>
              ))}
            </fieldset>
          )}
          <label className="grid max-w-md gap-1 text-sm">
            {m.geography_review_previous_source()}
            <Input name="previous-source" maxLength={36} autoComplete="off" />
          </label>
        </fieldset>
        {invalid && (
          <p role="status" className="text-sm">
            {m.geography_review_invalid_ids()}
          </p>
        )}
        {!command && (
          <Button ref={reviewButton} type="submit">
            {m.geography_review_continue()}
          </Button>
        )}
        {confirm && (
          <div className="space-y-2">
            <p role="status">
              {command.state === 'confirm' ? m.geography_review_confirm_help() : m.geography_review_uncertain()}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button ref={confirmation} type="button" onClick={() => void record(command.selection)}>
                {command.state === 'confirm' ? m.geography_review_confirm() : m.geography_retry()}
              </Button>
              {command.state === 'confirm' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    edited.current = true;
                    setCommand(undefined);
                    onBusy(false);
                  }}
                >
                  {m.access_cancel()}
                </Button>
              )}
            </div>
          </div>
        )}
        {command?.state === 'sending' && <p role="status">{m.geography_review_sending()}</p>}
        {(command?.state === 'conflict' || command?.state === 'invalid') && (
          <div className="space-y-2">
            <p role="status">
              {command.state === 'conflict' ? m.geography_review_conflict() : m.geography_review_invalid()}
            </p>
            <Button type="button" variant="outline" onClick={onReload}>
              {m.geography_review_open()}
            </Button>
          </div>
        )}
        {command?.state === 'recorded' && (
          <p role="status">{m.geography_review_recorded({ version: command.receipt.versionId })}</p>
        )}
      </form>
    </section>
  );
}

function BoundaryEvidence({ candidate }: { candidate: GeoPlaceBoundaryCandidate }) {
  const { source, citation, wikidataId, geometry } = candidate.boundary;
  const url = externalGeoHref(citation);
  const evidence = useMemo(() => {
    const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;
    let positions = 0;
    for (const part of parts) {
      for (const ring of part) {
        for (const [lon, lat] of ring) {
          west = Math.min(west, lon);
          south = Math.min(south, lat);
          east = Math.max(east, lon);
          north = Math.max(north, lat);
          positions += 1;
        }
      }
    }
    return { polygons: parts.length, positions, extent: [west, south, east, north] };
  }, [geometry]);
  return (
    <section aria-labelledby="geo-boundary-heading" className="space-y-2 border-s border-border ps-3 text-sm">
      <h3 id="geo-boundary-heading" className="font-medium">
        {m.geography_review_boundary()}
      </h3>
      <dl>
        <div>
          <dt className="font-medium">{m.geography_sources()}</dt>
          <dd>
            {url ? (
              <a href={url} rel="noreferrer" className="underline underline-offset-4">
                MLIT N03
              </a>
            ) : (
              'MLIT N03'
            )}
          </dd>
        </div>
        <div>
          <dt className="font-medium">{m.geography_review_boundary_dataset()}</dt>
          <dd className="wrap-anywhere">
            {source.external_id} · {source.record_revision} · {wikidataId}
          </dd>
        </div>
      </dl>
      <p>
        {m.geography_review_boundary_shape({
          polygons: String(evidence.polygons),
          positions: String(evidence.positions),
        })}
      </p>
      {evidence.positions > 0 && (
        <p>
          {m.geography_review_boundary_extent()} <code dir="ltr">{evidence.extent.join(', ')}</code>
        </p>
      )}
    </section>
  );
}
