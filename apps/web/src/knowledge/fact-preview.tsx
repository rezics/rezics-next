import type { ReactNode } from 'react';
import { CitedFact } from '../features/catalogue/source-fact-reading';
import type { FactInspection } from '../features/catalogue/source-fields';
import { referenceCopy } from './reference-copy';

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
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere [&_a]:underline [&_a]:underline-offset-4">
      <p role="status" className="text-sm text-muted-foreground">
        {copy.factCurrent}
      </p>
      <h4 className="font-semibold">
        <bdi>{title}</bdi>
      </h4>
      <CitedFact field={field || result.target.property} fact={fact} related={related} locale={locale}>
        {children}
      </CitedFact>
    </div>
  );
}
