import { m } from '../paraglide/messages.js';
import { IdentifierDetail } from '../resource-identifier';
import type { Candidate } from './candidates';

const names: Record<string, string> = {
  bangumi: 'Bangumi',
  vndb: 'VNDB',
  openlibrary: 'Open Library',
  wikidata: 'Wikidata',
};

export function candidateProviderName(source: string) {
  return Object.hasOwn(names, source) ? names[source]! : source;
}

export function CandidateSourceIdentity({
  source,
  locale,
}: {
  source: Extract<Candidate['source'], { source: string }>;
  locale: string;
}) {
  const options = { locale: locale as never };
  return (
    <dl className="min-w-0 space-y-2 py-2">
      <IdentifierDetail label={m.candidate_record({}, options)} value={source.external_id} locale={locale} />
      <IdentifierDetail
        label={m.candidate_source_revision({}, options)}
        value={source.record_revision}
        locale={locale}
      />
      <IdentifierDetail label={m.candidate_converter({}, options)} value={source.converter_revision} locale={locale} />
    </dl>
  );
}
