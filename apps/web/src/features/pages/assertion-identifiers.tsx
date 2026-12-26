import type { SubjectRead } from '@rezics/client';
import { m } from '../../paraglide/messages.js';
import { IdentifierDetail } from '../../resource-identifier';

/** Render inside an open evidence panel. The source controls which references can be disclosed. */
export function AssertionIdentifiers({
  holder,
  statement,
  revision,
  context,
  release,
  locale,
}: {
  holder: string;
  statement: SubjectRead['subject']['statements'][string][number];
  revision: number;
  context: string;
  release: string;
  locale: string;
}) {
  const o = { locale: locale as never };
  return (
    <dl className="grid min-w-0 gap-3 py-3 text-sm wrap-anywhere">
      <IdentifierDetail label={m.concept_visit_holder({}, o)} value={holder} locale={locale} />
      <IdentifierDetail label={m.concept_visit_property({}, o)} value={statement.property.id} locale={locale} />
      <IdentifierDetail label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
      {statement.references.map(({ hash }, index) => (
        <IdentifierDetail
          key={hash + ':' + index}
          label={m.quotation_source_reference({}, o)}
          value={hash}
          locale={locale}
        />
      ))}
      <div>
        <dt className="text-muted-foreground">{m.own_drafts_revision({}, o)}</dt>
        <dd>{revision}</dd>
      </div>
      <IdentifierDetail label={m.prq_context({}, o)} value={context} locale={locale} />
      <IdentifierDetail label={m.concept_explore_source_release({}, o)} value={release} locale={locale} />
      {statement.rezics && (statement.rezics.release !== release || statement.rezics.revision !== revision) && (
        <>
          <IdentifierDetail label={m.value_proposal_release({}, o)} value={statement.rezics.release} locale={locale} />
          <div>
            <dt className="text-muted-foreground">{m.statements_revision({}, o)}</dt>
            <dd>{statement.rezics.revision}</dd>
          </div>
        </>
      )}
    </dl>
  );
}
