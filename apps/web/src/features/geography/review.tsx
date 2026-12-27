import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ReviewPlace, type ChosenPlace } from './review-place';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Input } from '@rezics/ui/shadcn/input';
import type { GeoPlaceBoundaryCandidate } from '@rezics/geo-contract';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { requestLanguages } from '../../kernel/languages';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { externalGeoHref } from './model';
import {
  geoReviewId,
  proposalTarget,
  reviewAdoption,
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
  const [proposal, setProposal] = useState('');
  const [invalidTarget, setInvalidTarget] = useState(false);
  const [loadRevision, setLoadRevision] = useState(0);
  const subjectId = search.subject;
  const candidateId = search.candidate;
  const loading = Boolean(subjectId && candidateId && !read);
  useLoadingFeedback(loading);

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
    onDenied();
  };
  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const subject = form.get('subject');
    const next = proposalTarget(proposal, location.origin, geoReviewId(subject));
    if (!next || (subject && !geoReviewId(subject))) {
      setInvalidTarget(true);
      return;
    }
    setInvalidTarget(false);
    if (subjectId === next.subject && candidateId === next.candidate) reload();
    else onTarget(next);
  };

  return (
    <div className="@container space-y-6">
      {!loading && read?.state !== 'denied' && read?.state !== 'ready' && (
        <form
          onSubmit={open}
          className="grid min-w-0 items-end gap-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          {!read && <p className="col-span-full text-sm text-muted-foreground">{m.rw_geography_lookup()}</p>}
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            {m.geography_review_candidate()}
            <Input
              name="candidate"
              value={proposal}
              onChange={(event) => {
                setInvalidTarget(false);
                setProposal(event.currentTarget.value);
              }}
              spellCheck={false}
              maxLength={4096}
              autoComplete="off"
              required
            />
          </label>
          <ReviewPlace key={subjectId} name="subject" label={m.geography_review_subject()} initial={subjectId} />
          <Button type="submit" size="lg" className="ui-control-lg">
            {m.geography_review_open()}
          </Button>
          {(invalidTarget || read) && (
            <p role="status" className="col-span-full text-sm">
              {invalidTarget
                ? m.geography_review_invalid_ids()
                : read?.state === 'missing'
                  ? m.geography_review_missing()
                  : m.geography_review_read_failed()}
            </p>
          )}
        </form>
      )}
      {loading && <p role="status">{m.access_loading()}</p>}
      {read?.state === 'denied' && (
        <div className="space-y-2">
          <p role="status">{m.geography_access_denied()}</p>
          <Button className="ui-control" type="button" variant="outline" onClick={reload}>
            {m.geography_check_access()}
          </Button>
        </div>
      )}
      {read?.state === 'ready' && (
        <CandidateReview candidate={read.data} port={port} onDenied={retire} onReload={reload} />
      )}
    </div>
  );
}

function CandidateReview({
  candidate,
  port,
  onDenied,
  onReload,
}: {
  candidate: GeoReviewCandidate;
  port: GeoReviewPort;
  onDenied(): void;
  onReload(): void;
}) {
  const [places, setPlaces] = useState<Record<string, ChosenPlace | undefined>>({});
  const remember = (key: string) => (place: ChosenPlace | undefined) =>
    setPlaces((current) => ({ ...current, [key]: place }));
  const [command, setCommand] = useState<Command>();
  const [invalid, setInvalid] = useState(false);
  const [boundary, setBoundary] = useState<BoundaryRead | { state: 'loading' | 'invalid' }>();
  const boundaryRequest = useRef<AbortController>(undefined);
  const pending = useRef<AbortController>(undefined);
  const confirmation = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const edited = useRef(false);
  const { snapshot, subjectId, currentVersionId } = candidate;
  useLoadingFeedback(command?.state === 'sending' || boundary?.state === 'loading');
  const source = externalGeoHref(snapshot.citation);
  const primaryNames = snapshot.names.filter((name) => name.kind === 'primary');
  const label =
    requestLanguages(getLocale())
      .map((language) => primaryNames.find((name) => name.language === language))
      .find((name) => name !== undefined) ??
    primaryNames[0] ??
    snapshot.names[0];
  const otherNames = snapshot.names.filter((name) => name.value !== label?.value || name.language !== label?.language);
  const addressLines = snapshot.address?.lines.filter((line) => line.value.trim()) ?? [];
  useEffect(
    () => () => {
      boundaryRequest.current?.abort();
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (command?.state === 'confirm' || command?.state === 'uncertain') confirmation.current?.focus();
    if (command?.state === 'recorded' || command?.state === 'invalid' || command?.state === 'conflict') {
      result.current?.focus();
    }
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
    const value = new FormData(event.currentTarget).get('boundary');
    const boundaryCandidateId =
      typeof value === 'string' ? proposalTarget(value, location.origin, subjectId, true)?.candidate : undefined;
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
    const input = reviewAdoption(candidate, form, boundary?.state === 'ready' ? boundary.data : undefined);
    if (!input) {
      setInvalid(true);
      return;
    }
    if (boundary?.state === 'loading') clearBoundary();
    setInvalid(false);
    setCommand({
      state: 'confirm',
      selection: {
        idempotencyKey: crypto.randomUUID(),
        input,
      },
    });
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
      } else if (reply.state === 'conflict' || reply.state === 'invalid') {
        setCommand({ state: reply.state });
      } else setCommand({ state: 'uncertain', selection });
    } catch {
      if (!controller.signal.aborted) setCommand({ state: 'uncertain', selection });
    } finally {
      if (pending.current === controller) pending.current = undefined;
    }
  }

  const selection = command && 'selection' in command ? command.selection : undefined;
  const finished = command?.state === 'recorded' || command?.state === 'conflict' || command?.state === 'invalid';
  const selectedGeometry = selection?.input.geometry;
  const showBoundary = !command || (selectedGeometry && 'boundaryCandidateId' in selectedGeometry);
  const sourceRecord = `Wikidata ${snapshot.source.external_id} · ${snapshot.source.record_revision}`;
  const links = (
    <div className="flex flex-wrap gap-2">
      <Link
        to="/subjects/$id"
        params={{ id: subjectId }}
        preload={false}
        className={buttonVariants({
          variant: command?.state === 'recorded' ? 'default' : 'outline',
          className: 'ui-control',
        })}
      >
        {m.geography_open_subject()}
      </Link>
      <Link
        to="/geography/review"
        search={{ subject: subjectId }}
        preload={false}
        className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}
      >
        {m.rwgeoentry_another()}
      </Link>
    </div>
  );
  return (
    <section
      aria-labelledby="geo-candidate-heading"
      className="grid min-w-0 items-start gap-6 border-t pt-5 @4xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] @4xl:gap-10"
    >
      <div className="min-w-0 space-y-4 wrap-anywhere">
        <div className="space-y-1">
          <h2 id="geo-candidate-heading" ref={heading} tabIndex={-1} className="scroll-mt-24">
            <span className="block text-sm font-medium text-muted-foreground">{m.rwgeoentry_proposal()}</span>
            <bdi className="block text-2xl font-semibold tracking-tight" lang={label?.language}>
              {label?.value ?? snapshot.source.external_id}
            </bdi>
          </h2>
          {source ? (
            <a href={source} rel="noreferrer" className="inline-block py-1 text-sm underline underline-offset-4">
              {sourceRecord}
            </a>
          ) : (
            <p className="text-sm">{sourceRecord}</p>
          )}
        </div>
        <dl className="space-y-2 text-sm leading-relaxed [&_dt]:font-medium [&_dt]:text-muted-foreground">
          {(addressLines.length > 0 || snapshot.address?.postalCode?.trim()) && (
            <div>
              <dt className="font-medium">{m.geography_review_address()}</dt>
              <dd>
                {addressLines.map((line, index) => (
                  <div key={index} lang={line.language}>
                    {line.value}
                  </div>
                ))}
                {snapshot.address?.postalCode}
              </dd>
            </div>
          )}
        </dl>
        {!selection && (
          <ReferenceDetails
            candidate={candidate}
            version={command?.state === 'recorded' ? command.receipt.versionId : !command ? currentVersionId : null}
          />
        )}
        {!command && links}
        {otherNames.length > 0 && (
          <NativeDisclosure label={m.showcase_people_names()}>
            <ul className="space-y-1">
              {otherNames.map((name, index) => (
                <li key={index} lang={name.language} dir="auto">
                  {name.value}
                </li>
              ))}
            </ul>
          </NativeDisclosure>
        )}
      </div>
      <div className="min-w-0 space-y-5 wrap-anywhere">
        <NativeDisclosure label={m.geography_review_boundary()} hidden={command !== undefined}>
          <form onSubmit={(event) => void inspectBoundary(event)} className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-0 flex-[1_1_14rem] gap-1.5 text-sm font-medium">
              {m.geography_review_boundary_candidate()}
              <Input
                name="boundary"
                spellCheck={false}
                maxLength={4096}
                autoComplete="off"
                required
                disabled={command !== undefined}
                onChange={clearBoundary}
              />
            </label>
            <Button
              type="submit"
              variant="outline"
              className="ui-control"
              disabled={command !== undefined || boundary?.state === 'loading'}
            >
              {m.geography_review_boundary_open()}
            </Button>
          </form>
          {boundary?.state === 'loading' && <p role="status">{m.access_loading()}</p>}
          {boundary?.state === 'invalid' && <p role="status">{m.geography_review_invalid_ids()}</p>}
          {boundary?.state === 'missing' && <p role="status">{m.geography_review_boundary_missing()}</p>}
          {boundary?.state === 'unavailable' && <p role="status">{m.geography_review_read_failed()}</p>}
        </NativeDisclosure>
        {showBoundary && boundary?.state === 'ready' && <BoundaryEvidence candidate={boundary.data} />}
        <form onSubmit={prepare} className="space-y-3">
          <fieldset hidden={command !== undefined} disabled={command !== undefined} className="min-w-0 space-y-5">
            <fieldset className="min-w-0 space-y-2">
              <legend id="geo-geometry" className="font-semibold">
                {m.geography_review_geometry()}
              </legend>
              <RadioGroup
                aria-labelledby="geo-geometry"
                name="geometry"
                required
                disabled={command !== undefined}
                className="gap-0 divide-y"
              >
                {snapshot.points.map((point, index) => (
                  <Field orientation="horizontal" key={point.claimId} className="min-w-0 py-2">
                    <RadioGroupItem id={'point-' + index} value={point.claimId} />
                    <FieldLabel htmlFor={'point-' + index} className="min-w-0 py-1">
                      <span className="min-w-0 space-y-1">
                        <PointEvidence point={point} />
                        {snapshot.points.some(
                          (other) =>
                            other !== point &&
                            other.coordinates[0] === point.coordinates[0] &&
                            other.coordinates[1] === point.coordinates[1] &&
                            other.accuracyMeters === point.accuracyMeters,
                        ) && (
                          <code className="block break-all text-xs font-normal text-muted-foreground">
                            {shortenIdentifier(
                              point.claimId.split('$').at(-1)!,
                              snapshot.points.map((item) => item.claimId.split('$').at(-1)!),
                            )}
                          </code>
                        )}
                      </span>
                    </FieldLabel>
                  </Field>
                ))}
                {boundary?.state === 'ready' && (
                  <Field orientation="horizontal" className="min-h-11">
                    <RadioGroupItem id="choose-boundary" value="boundary" />
                    <FieldLabel htmlFor="choose-boundary" className="min-w-0 py-1">
                      <span>{m.geography_review_boundary()}</span>
                    </FieldLabel>
                  </Field>
                )}
                <Field orientation="horizontal" className="min-h-11">
                  <RadioGroupItem id="choose-none" value="none" />
                  <FieldLabel htmlFor="choose-none">{m.geography_review_no_geometry()}</FieldLabel>
                </Field>
              </RadioGroup>
            </fieldset>
            {snapshot.parents.length > 0 && (
              <fieldset className="min-w-0 space-y-3 border-t pt-3">
                <legend className="font-medium">{m.geography_review_parents()}</legend>
                <p className="text-sm text-muted-foreground">{m.geography_review_parent_help()}</p>
                {snapshot.parents.map((parent) => (
                  <ReviewPlace
                    key={parent.claimId}
                    name={parent.claimId}
                    label={
                      m.geography_review_parent({ externalId: parent.externalId }) +
                      (snapshot.parents.some((other) => other !== parent && other.externalId === parent.externalId)
                        ? ' · ' +
                          shortenIdentifier(
                            parent.claimId.split('$').at(-1)!,
                            snapshot.parents.map((item) => item.claimId.split('$').at(-1)!),
                          )
                        : '')
                    }
                    onChange={remember(parent.claimId)}
                    disabled={command !== undefined}
                  />
                ))}
              </fieldset>
            )}
            <ReviewPlace
              name="previous-source"
              label={m.geography_review_previous_source()}
              onChange={remember('previous-source')}
              disabled={command !== undefined}
            />
          </fieldset>
          {invalid && (
            <p role="status" className="text-sm">
              {m.geography_review_invalid_ids()}
            </p>
          )}
          {!command && (
            <Button ref={reviewButton} type="submit" className="ui-control">
              {m.geography_review_continue()}
            </Button>
          )}
          {selection && <DecisionSummary candidate={candidate} input={selection.input} places={places} />}
          {(command?.state === 'confirm' || command?.state === 'uncertain') && (
            <div className="space-y-3">
              <p id="geo-decision-help" role="status">
                {command.state === 'confirm' ? m.geography_review_confirm_help() : m.geography_review_uncertain()}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="ui-control"
                  ref={confirmation}
                  type="button"
                  aria-describedby="geo-decision-help geo-selection"
                  onClick={() => void record(command.selection)}
                >
                  {command.state === 'confirm' ? m.geography_review_confirm() : m.geography_retry()}
                </Button>
                {command.state === 'confirm' && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    onClick={() => {
                      edited.current = true;
                      setCommand(undefined);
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
              <p role="status" ref={result} tabIndex={-1} className="scroll-mt-24">
                {command.state === 'conflict' ? m.geography_review_conflict() : m.geography_review_invalid()}
              </p>
              <Button className="ui-control" type="button" variant="outline" onClick={onReload}>
                {m.geography_review_open()}
              </Button>
            </div>
          )}
          {command?.state === 'recorded' && (
            <p role="status" ref={result} tabIndex={-1} className="scroll-mt-24 font-medium">
              {m.geography_review_recorded()}
            </p>
          )}
          {finished && links}
        </form>
      </div>
    </section>
  );
}

function PointEvidence({ point }: { point: GeoReviewCandidate['snapshot']['points'][number] }) {
  return (
    <>
      <code dir="ltr" className="block tabular-nums">
        {point.coordinates.join(', ')}
      </code>
      <span className="block text-sm font-normal">
        {point.accuracyMeters === null
          ? m.rw_geography_accuracy_unknown()
          : m.geography_review_accuracy({ meters: String(point.accuracyMeters) })}
      </span>
    </>
  );
}

function parentName(candidate: GeoReviewCandidate, claimId: string) {
  const parent = candidate.snapshot.parents.find((item) => item.claimId === claimId);
  return parent ? m.geography_review_parent({ externalId: parent.externalId }) : m.geography_review_parents();
}

function ReferenceDetails({
  candidate,
  version,
  input,
}: {
  candidate: GeoReviewCandidate;
  version: string | null;
  input?: GeoReviewAdoption;
}) {
  const geometry = input?.geometry;
  return (
    <NativeDisclosure label={m.geography_review_references()}>
      <dl className="space-y-3 text-sm">
        <IdentifierDetail label={m.geography_review_subject()} value={candidate.subjectId} />
        <IdentifierDetail label={m.rwgeoentry_proposal()} value={candidate.candidateId} />
        {version && <IdentifierDetail label={m.geography_review_current_version()} value={version} />}
        {geometry &&
          ('claimId' in geometry ? (
            <IdentifierDetail label={m.geography_review_geometry()} value={geometry.claimId} />
          ) : (
            <IdentifierDetail label={m.geography_review_boundary()} value={geometry.boundaryCandidateId} />
          ))}
        {input?.parents.map((parent) => (
          <div className="space-y-2" key={parent.claimId}>
            <IdentifierDetail label={parentName(candidate, parent.claimId)} value={parent.claimId} />
            <IdentifierDetail label={m.geography_review_subject()} value={parent.subjectId} />
          </div>
        ))}
        {input?.previousSourceSubjectId && (
          <IdentifierDetail label={m.geography_review_previous_source()} value={input.previousSourceSubjectId} />
        )}
      </dl>
    </NativeDisclosure>
  );
}

function DecisionSummary({
  candidate,
  input,
  places,
}: {
  candidate: GeoReviewCandidate;
  input: GeoReviewAdoption;
  places: Record<string, ChosenPlace | undefined>;
}) {
  const { geometry } = input;
  const point =
    geometry && 'claimId' in geometry
      ? candidate.snapshot.points.find((item) => item.claimId === geometry.claimId)
      : undefined;
  return (
    <section
      id="geo-selection"
      aria-labelledby="geo-decision"
      className="space-y-3 border-t pt-4 text-sm wrap-anywhere"
    >
      <h3 className="text-lg font-semibold" id="geo-decision">
        {m.rw_geography_decision()}
      </h3>
      <dl className="space-y-3 [&_dt]:font-medium">
        <div>
          <dt>{m.geography_review_geometry()}</dt>
          <dd>
            {point ? (
              <PointEvidence point={point} />
            ) : geometry ? (
              m.geography_review_boundary()
            ) : (
              m.geography_review_no_geometry()
            )}
          </dd>
        </div>
        {input.parents.map((parent) => (
          <div key={parent.claimId}>
            <dt>{parentName(candidate, parent.claimId)}</dt>
            <dd>{places[parent.claimId]?.title || <ResourceIdentifier value={parent.subjectId} />}</dd>
          </div>
        ))}
        {input.previousSourceSubjectId && (
          <div>
            <dt>{m.geography_review_previous_source()}</dt>
            <dd>{places['previous-source']?.title || <ResourceIdentifier value={input.previousSourceSubjectId} />}</dd>
          </div>
        )}
      </dl>
      <ReferenceDetails candidate={candidate} version={input.expectedVersionId} input={input} />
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
