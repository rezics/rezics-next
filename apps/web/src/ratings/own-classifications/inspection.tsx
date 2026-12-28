import { ClassificationAnswer, classificationCountStatus } from '../classification-ballot';
import { IdentifierDetail } from '../../resource-identifier';
import { subjectCompanionHref } from '../../subject/subject-href';
import { AssociationDetails } from '../association-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { ClassificationEditor, type ClassificationCommands, type ClassificationReceipts } from './editor';
import type { OwnClassification } from './types';

export const classificationControl = 'ui-control';

/** Supplied detail belongs to exactly one original inventory occurrence. */
export function ClassificationInspection({
  id,
  titleId,
  row,
  commands,
  locale,
  isCurrent,
  refresh,
  onProtection,
  receipts,
  onClose,
}: {
  id: string;
  titleId: string;
  row: OwnClassification;
  commands?: ClassificationCommands | undefined;
  locale: string;
  isCurrent: () => boolean;
  refresh: () => Promise<unknown>;
  onProtection: (value: boolean) => void;
  receipts: ClassificationReceipts;
  onClose: () => void;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="col-span-full min-w-0 space-y-4 border-s-2 border-primary ps-4 wrap-anywhere sm:ps-6"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          if (isCurrent()) onClose();
        }
      }}
    >
      {commands ? (
        <ClassificationEditor
          row={row}
          commands={commands}
          locale={locale}
          isCurrent={isCurrent}
          refresh={refresh}
          onProtection={onProtection}
          receipts={receipts}
        />
      ) : (
        <p role="status">{m.own_classifications_commands_unavailable({}, options)}</p>
      )}
      {row.state === 'available' ? (
        <>
          <Aggregate row={row} locale={locale} />
          {row.target.type === 'skos:Concept' && row.target.id === row.association.targetId && (
            <a
              className="ui-control-sm inline-flex items-center text-sm text-destination underline underline-offset-4"
              href={subjectCompanionHref({ id: row.target.id, label: '' }, locale, 'concepts')}
              onClick={(event) => {
                if (!isCurrent()) event.preventDefault();
              }}
            >
              {m.subject_classification_meaning({}, options)}
            </a>
          )}
          <details>
            <NativeDisclosureSummary className={`${classificationControl} cursor-pointer underline`}>
              {m.own_classifications_technical({}, options)}
            </NativeDisclosureSummary>
            <div className="min-w-0 space-y-3 pt-3">
              {row.own.pending === 'current' ? <p>{m.own_classifications_snapshot_current({}, options)}</p> : null}
              <dl className="grid min-w-0 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <IdentifierDetail
                  label={m.own_classifications_subject({}, options)}
                  value={row.subjectId}
                  locale={locale}
                />
                <IdentifierDetail
                  label={m.own_classifications_concept({}, options)}
                  value={row.association.targetId}
                  locale={locale}
                />
                <div>
                  <dt className="text-muted-foreground">{m.own_classifications_revision({}, options)}</dt>
                  <dd>{row.own.revision}</dd>
                </div>
                <IdentifierDetail
                  label={m.own_classifications_context({}, options)}
                  value={row.association.contextId}
                  locale={locale}
                />
                <AssociationDetails association={row.association} locale={locale} />
                <IdentifierDetail
                  label={m.own_classifications_statement_slot({}, options)}
                  value={row.association.slotId}
                  locale={locale}
                />
                <IdentifierDetail
                  label={m.own_classifications_binding_hash({}, options)}
                  value={row.association.bindingHash}
                  locale={locale}
                />
                <IdentifierDetail
                  label={m.own_classifications_statement_digest({}, options)}
                  value={row.association.statementDigest}
                  locale={locale}
                />
                <IdentifierDetail
                  label={m.own_classifications_qualifiers_digest({}, options)}
                  value={row.association.qualifiersDigest}
                  locale={locale}
                />
              </dl>
              {row.aggregate?.state === 'published' ? (
                <p>{m.library_publication_published_generation({ generation: row.aggregate.generation }, options)}</p>
              ) : null}
            </div>
          </details>
        </>
      ) : null}
    </section>
  );
}

export function ClassificationAvailability({ row, locale }: { row: OwnClassification; locale: string }) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  if (row.actions.state === 'withheld')
    return <p role="status">{m.own_classifications_actions_withheld({}, options)}</p>;
  if (row.actions.state === 'withdraw-only') return <p>{m.own_classifications_withdraw_only({}, options)}</p>;
  if (row.actions.state === 'read-only') return <p>{m.own_classifications_read_only({}, options)}</p>;
  return null;
}

export function OwnState({ row, locale, snapshot }: { row: OwnClassification; locale: string; snapshot: boolean }) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  return (
    <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm leading-relaxed">
      <ClassificationAnswer kind={snapshot ? 'loaded' : 'saved'} value={row.own} locale={options.locale} />
      {row.own.pending !== 'current' || row.state !== 'available' ? (
        <p className="text-muted-foreground">{classificationCountStatus(row.own.pending, snapshot, options.locale)}</p>
      ) : null}
    </div>
  );
}

function Aggregate({ row, locale }: { row: OwnClassification; locale: string }) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  if (!row.aggregate) return null;
  if (row.aggregate.state === 'suppressed') return <p>{m.subject_classification_assessment_suppressed({}, options)}</p>;
  const number = new Intl.NumberFormat(locale);
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <h3 className="w-full font-medium text-foreground">
        {m.subject_classification_assessment_published({}, options)}
      </h3>
      <p>
        {m.subject_classification_assessment_support_count(
          { count: number.format(row.aggregate.supportCount) },
          options,
        )}
      </p>
      <p>
        {m.subject_classification_assessment_oppose_count({ count: number.format(row.aggregate.opposeCount) }, options)}
      </p>
      <p>
        {m.subject_classification_assessment_lie_count(
          { count: number.format(row.aggregate.falsePositiveCount) },
          options,
        )}
      </p>
      {row.aggregate.supportFraction !== null ? (
        <p>
          {m.subject_classification_assessment_support_fraction(
            { fraction: number.format(row.aggregate.supportFraction * 100) },
            options,
          )}
        </p>
      ) : null}
      <time dateTime={row.aggregate.asOf} title={row.aggregate.asOf}>
        {m.subject_classification_assessment_as_of(
          {
            date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
              new Date(row.aggregate.asOf),
            ),
          },
          options,
        )}
      </time>
    </div>
  );
}
