import type { SubjectRead } from '@rezics/client';
import { m } from '../../paraglide/messages.js';
import { IdentifierDetail } from '../../resource-identifier';

/** The published statement and the definition release that accepted it, inside an open evidence panel. */
export function StatementEvidenceDetails({
  statement,
  locale,
}: {
  statement: SubjectRead['subject']['statements'][string][number];
  locale: string;
}) {
  const o = { locale: locale as never };
  return (
    <dl className="min-w-0 space-y-2 text-sm">
      <IdentifierDetail label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
      <div>
        <dt className="text-muted-foreground">{m.candidate_rank({}, o)}</dt>
        <dd>{statement.rank}</dd>
      </div>
      <IdentifierDetail label={m.value_proposal_release({}, o)} value={statement.rezics.release} locale={locale} />
    </dl>
  );
}
