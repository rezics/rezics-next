import type { ReactNode } from 'react';
import { CitationPart, FactCitations, SourceFactValue } from '../features/catalogue/source-value';
import type { PageLink } from '../features/pages/shared';
import type { FactInspection } from './fact-read';
import { referenceCopy } from './reference-copy';

const EvidenceLink: PageLink = (props) => <a {...props} target="_blank" rel="noreferrer" />;

export function FactPreview({
  result,
  locale,
  children,
}: {
  result: FactInspection;
  locale: string;
  children?: ReactNode;
}) {
  const copy = referenceCopy(locale);
  if (result.state === 'changed') return <p role="status">{copy.factChanged}</p>;
  const { title, field, fact, related } = result;
  const reading = { locale, related, link: EvidenceLink };
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere [&_a]:underline [&_a]:underline-offset-4">
      <p role="status" className="text-sm text-muted-foreground">
        {copy.factCurrent}
      </p>
      <h4 className="font-semibold">
        <bdi>{title}</bdi>
      </h4>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <bdi className="text-sm text-muted-foreground">{field || result.target.property}</bdi>
        <SourceFactValue fact={fact} {...reading} />
        {children}
      </div>
      {fact.qualifiers.map((part, index) => (
        <CitationPart openInNewTab key={index} part={part} {...reading} />
      ))}
      <FactCitations openInNewTab fact={fact} {...reading} />
    </div>
  );
}
