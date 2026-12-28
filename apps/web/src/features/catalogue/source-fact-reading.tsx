import type { ComponentProps, ReactNode } from 'react';
import type { PageLink } from '../pages/shared';
import { CitationPart, FactCitations, SourceFactValue } from './source-value';

export { SourceFactValue };

const EvidenceLink: PageLink = (props) => <a {...props} target="_blank" rel="noreferrer" />;

/** A cited assertion keeps its own qualifiers and reference groups. Evidence opens beside the citing document. */
export function CitedFact({
  field,
  fact,
  related,
  locale,
  children,
}: Omit<ComponentProps<typeof SourceFactValue>, 'link'> & { field: string; children?: ReactNode }) {
  const reading = { locale, related, link: EvidenceLink };
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <bdi className="text-sm text-muted-foreground">{field}</bdi>
        <SourceFactValue fact={fact} {...reading} />
        {children}
      </div>
      {fact.qualifiers.map((part, index) => (
        <CitationPart openInNewTab key={index} part={part} {...reading} />
      ))}
      <FactCitations openInNewTab fact={fact} {...reading} />
    </>
  );
}
