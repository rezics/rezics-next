import { IdentifierDetail, ResourceIdentifier } from '../../../resource-identifier';
import { ResourceDetails } from '../../../resource-details';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { m } from '../../../paraglide/messages.js';
import { creditDestinationHref } from './destinations';
import { personReaderAnchor } from '../person-reader/contract';
import { useCharacterReadingSlots, type LinkProps, type Snak } from '../character-reading-port';
import { candidateContext } from '../../../subject/candidates';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import type { RelationTransport } from '../../../subject/relation-candidates';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { RelationEditor } from '../relation-editor';
import type { DetailRead } from '../subject-changes';
import { ChangeExplanation } from '../subject-changes-explanation';
import {
  creditCorrection,
  creditRelated,
  creditWindowHref,
  type CreditAssertion,
  type CreditCorrection,
  type CreditVisit,
} from './model';

const wrapTarget = 'ui-control justify-start text-start';
const wrapLink = cn(buttonVariants({ variant: 'link' }), wrapTarget, 'underline');

export function CreditInspection({
  credit,
  visit,
  title,
  propertyLabel,
  locale,
  onClose,
  metadata,
  transport,
  signedIn,
  search,
  isCurrent,
  returnFocus,
}: {
  credit: CreditAssertion;
  visit: CreditVisit;
  title: string;
  propertyLabel: string;
  locale: string;
  onClose: () => void;
  metadata: () => Promise<DetailRead>;
  transport: RelationTransport;
  signedIn: boolean;
  search: EntityPickerSearch;
  isCurrent: () => boolean;
  returnFocus?: (() => HTMLElement | null) | undefined;
}) {
  const { navigation, presentation } = useCharacterReadingSlots();
  const CandidateValue = presentation.CandidateValue;
  const lifetime = useCatalogueLifetime(JSON.stringify([credit, visit, locale]));
  const current = () => lifetime.active() && isCurrent();
  const [detail, setDetail] = useState<DetailRead>();
  const [readingMetadata, setReadingMetadata] = useState(false);
  const metadataActive = useRef(false);
  const [correction, setCorrection] = useState<CreditCorrection>();
  const [readingCorrection, setReadingCorrection] = useState(false);
  const [editing, setEditing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const o = { locale: locale as never };
  const statement = credit.statement;
  const related = creditRelated(credit, locale);
  const destination = (href: string) => creditDestinationHref(href, visit, credit, locale, navigation.withVisitReturn);
  useEffect(() => {
    let cancelled = false;
    if (!signedIn || !credit.slot || visit.context !== candidateContext || !current()) return;
    setReadingCorrection(true);
    void transport
      .read(credit.slot)
      .then((read) => {
        if (!cancelled && current()) setCorrection(creditCorrection(credit, visit, read));
      })
      .catch(() => {
        if (!cancelled && current()) setCorrection({ state: 'unavailable' });
      })
      .finally(() => {
        if (!cancelled && current()) setReadingCorrection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [credit, visit, signedIn, transport, lifetime, attempt]);

  async function inspectRevision() {
    if (metadataActive.current || !current()) return;
    metadataActive.current = true;
    setReadingMetadata(true);
    try {
      const result = await metadata();
      if (current())
        setDetail(
          result.kind !== 'ready' ||
            (result.detail.id === credit.holder && result.detail.revision === statement.rezics.revision)
            ? result
            : { kind: 'unavailable' },
        );
    } catch {
      if (current()) setDetail({ kind: 'unavailable' });
    } finally {
      metadataActive.current = false;
      if (current()) setReadingMetadata(false);
    }
  }
  function value(snak: Snak) {
    // CandidateValue has a generic unlabelled-item link. An inspector must never invent a hidden target link.
    if (
      snak.property.data_type === 'wikibase-item' &&
      snak.value.type === 'value' &&
      (typeof snak.value.content !== 'string' || !Object.hasOwn(related, snak.value.content))
    )
      return <span>{m.subject_value_unlabelled({}, o)}</span>;
    const biography =
      snak === statement &&
      statement.value.content === visit.person &&
      credit.related[visit.person]?.type === 'schema:Person';
    const Target = (props: LinkProps) => (
      <a
        {...props}
        className={
          biography ? cn(props.className, 'inline-flex max-w-full items-center max-md:min-h-11') : props.className
        }
        href={destination(biography ? `${props.href}#${personReaderAnchor}` : props.href)}
      />
    );
    return <CandidateValue snak={snak} related={related} locale={locale} link={Target} />;
  }
  function part(snak: Snak, index: number) {
    return (
      <li key={index} className="min-w-0 space-y-1" data-property={snak.property.id}>
        <span className="text-muted-foreground">
          {visit.labels?.[snak.property.id] || m.credit_label_unavailable({}, o)}
        </span>{' '}
        {value(snak)}
      </li>
    );
  }
  const qualifiers = new Set(statement.qualifiers.map((part) => part.property.id));
  const citations = new Set(statement.references.flatMap((ref) => ref.parts.map((part) => part.property.id)));
  const fields = [
    { label: m.credit_qualifiers({}, o), ids: [...qualifiers].filter((id) => id !== statement.property.id) },
    {
      label: m.credit_citations({}, o),
      ids: [...citations].filter((id) => id !== statement.property.id && !qualifiers.has(id)),
    },
  ];
  const failedDetail = detail && detail.kind !== 'ready';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !editing && current()) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={returnFocus}
        className={cn(
          'sm:max-w-2xl data-nested-dialog-open:opacity-25',
          // Keep the nested dialog's dismissal backdrop above the credit actions along with its popup.
          '[&~[data-slot=dialog-portal]]:relative [&~[data-slot=dialog-portal]]:z-50',
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {m.credit_inspect({}, o)}: {title}
          </DialogTitle>
          <DialogDescription>{m.credit_original({}, o)}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
          <p>
            {propertyLabel} → {value(statement)}
          </p>
          <p>{m.credit_inverse({}, o)}</p>
          <nav aria-label={m.credit_original({}, o)} className="flex flex-wrap gap-4">
            <a
              className={wrapLink}
              href={destination(navigation.subjectViewHref({ id: credit.holder, label: title }, locale, 'overview'))}
            >
              {title}
            </a>
            <a
              className={wrapLink}
              href={destination(navigation.subjectViewHref({ id: credit.holder, label: title }, locale, 'sources'))}
            >
              {m.subject_sources({}, o)}
            </a>
          </nav>
          {statement.qualifiers.length > 0 && (
            <ul className="space-y-2" aria-label={m.credit_qualifiers({}, o)}>
              {statement.qualifiers.map(part)}
            </ul>
          )}
          <section aria-label={m.credit_citations({}, o)} className="space-y-2">
            <h3 className="font-medium">{m.credit_citations({}, o)}</h3>
            {statement.references.length ? (
              <ol className="list-decimal space-y-3 ps-5">
                {statement.references.map((reference, index) => (
                  <li key={index}>
                    <ul className="space-y-2">{reference.parts.map(part)}</ul>
                  </li>
                ))}
              </ol>
            ) : (
              <p>{m.credit_no_disclosed_citations({}, o)}</p>
            )}
          </section>
          <section aria-label={m.credit_revision({}, o)} className="space-y-2">
            <h3 className="font-medium">{m.credit_revision({}, o)}</h3>
            <ResourceDetails label={m.credit_technical({}, o)} locale={locale}>
              <dl className="space-y-3">
                <IdentifierDetail label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
                <IdentifierDetail
                  label={
                    propertyLabel && propertyLabel !== statement.property.id
                      ? propertyLabel
                      : m.identifiers_inspect_property({}, o)
                  }
                  value={statement.property.id}
                  locale={locale}
                />
                {fields.map(
                  ({ label, ids }) =>
                    ids.length > 0 && (
                      <div key={label}>
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="flex min-w-0 flex-wrap items-baseline gap-x-4">
                          {ids.map((id) => (
                            <ResourceIdentifier
                              key={id}
                              full
                              label={visit.labels?.[id] || label}
                              value={id}
                              locale={locale}
                            />
                          ))}
                        </dd>
                      </div>
                    ),
                )}
                <div>
                  <dt className="text-muted-foreground">{m.value_proposal_revision({}, o)}</dt>
                  <dd>{statement.rezics.revision}</dd>
                </div>
                <IdentifierDetail
                  label={m.value_proposal_release({}, o)}
                  value={statement.rezics.release}
                  locale={locale}
                />
              </dl>
            </ResourceDetails>
            <p className="text-muted-foreground">{m.credit_metadata_meaning({}, o)}</p>
            <Button
              variant="outline"
              className={wrapTarget}
              disabled={readingMetadata || editing}
              onClick={() => void inspectRevision()}
            >
              {readingMetadata
                ? m.candidate_loading({}, o)
                : failedDetail
                  ? m.credit_retry_revision({}, o)
                  : m.credit_read_revision({}, o)}
            </Button>
            {failedDetail && <p role="status">{m.credit_revision_unavailable({}, o)}</p>}
            {detail?.kind === 'ready' && (
              <ChangeExplanation detail={detail.detail} revision={statement.rezics.revision} locale={locale} />
            )}
          </section>
          <section aria-label={m.credit_correct({}, o)} className="space-y-3">
            {editing && correction?.state === 'ready' ? (
              <RelationEditor
                id={credit.holder}
                locale={locale}
                initial={correction.read}
                composition={correction.composition}
                transport={transport}
                search={search}
                propertyIds={[statement.property.id]}
                initialProperty={statement.property.id}
                embedded
                requireCloseConfirmation
                onClose={() => {
                  if (current()) setEditing(false);
                }}
              />
            ) : (
              <>
                <p role="status">
                  {readingCorrection
                    ? m.candidate_loading({}, o)
                    : !signedIn
                      ? m.relation_sign_in({}, o)
                      : correction?.state === 'denied'
                        ? m.credit_correction_denied({}, o)
                        : correction?.state === 'stale'
                          ? m.credit_correction_stale({}, o)
                          : correction?.state === 'ready'
                            ? m.credit_proposal_meaning({}, o)
                            : m.credit_correction_unavailable({}, o)}
                </p>
                {correction?.state === 'ready' && (
                  <Button
                    className={wrapTarget}
                    disabled={readingMetadata}
                    onClick={() => {
                      if (current()) setEditing(true);
                    }}
                  >
                    {m.credit_correct({}, o)}
                  </Button>
                )}
                {correction?.state === 'stale' && (
                  <a className={wrapLink} href={creditWindowHref(visit, locale, credit)}>
                    {m.credit_refresh_window({}, o)}
                  </a>
                )}
                {correction?.state === 'unavailable' && (
                  <Button
                    variant="outline"
                    className={wrapTarget}
                    onClick={() => {
                      if (current()) setAttempt((value) => value + 1);
                    }}
                  >
                    {m.credit_retry_correction({}, o)}
                  </Button>
                )}
              </>
            )}
          </section>
        </div>
        {!editing && (
          <Button
            variant="outline"
            className={wrapTarget}
            onClick={() => {
              if (current()) onClose();
            }}
          >
            {m.credit_close({}, o)}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
