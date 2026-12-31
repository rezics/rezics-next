import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CandidateValue } from '../../pages/scalar-value';
import { pageText, type Related, type Snak, type PageLink } from '../../pages/shared';
import { LiteraryAssertionInspection } from '../literary-visit/inspection';
import { literaryFocusId } from '../literary-visit/navigation';
import type { LiteraryAssertion, LiteraryDefinitions, LiteraryState } from './model';
import { literaryStyle } from './style';

export function LiteraryStatus({ state, locale }: { state: LiteraryState; locale: string }) {
  const o = { locale: locale as never };
  const text = {
    loading: () => m.subject_relation_loading({}, o),
    preparing: () => m.literary_grain_preparing({}, o),
    empty: () => m.literary_grain_empty({}, o),
    sparse: () => m.literary_grain_sparse({}, o),
    ready: () => m.literary_grain_window({}, o),
    withheld: () => m.literary_grain_withheld({}, o),
    unavailable: () => m.literary_grain_unavailable({}, o),
    unsupported: () => m.literary_grain_unsupported({}, o),
  }[state]();
  return (
    <p role="status" data-state={state} className="text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function DisclosedValue({
  snak,
  related,
  locale,
  link,
}: {
  snak: Snak;
  related: Related;
  locale: string;
  link: PageLink;
}) {
  const target =
    snak.value.type === 'value' && snak.property.data_type === 'wikibase-item' ? snak.value.content : undefined;
  // A public id without this response's disclosed summary is never a navigation grant.
  if (typeof target === 'string' && !Object.hasOwn(related, target))
    return <span>{m.literary_grain_withheld({}, { locale: locale as never })}</span>;
  return <CandidateValue snak={snak} related={related} locale={locale} link={link} />;
}

/** Shared native value rendering preserves source strings, quantity datatypes and partial date precision. */
export function LiteraryAssertionView({
  assertion,
  definitions,
  locale,
  link,
  membership = false,
  showValue = true,
  showReferences = false,
  inspection,
  focusId,
}: {
  assertion: LiteraryAssertion;
  definitions: LiteraryDefinitions;
  locale: string;
  link: PageLink;
  membership?: boolean;
  showValue?: boolean;
  showReferences?: boolean;
  inspection?: { holder: ReactNode; candidate: ReactNode } | undefined;
  focusId?: string | undefined;
}) {
  const { statement, related } = assertion;
  const groupInspection = statement.property.id === 'schema:exampleOfWork' && statement.references.length > 0;
  const o = { locale: locale as never };
  const propertyLabel = (snak: Snak) => pageText(definitions.properties[snak.property.id]?.labels, locale);
  const part = (snak: Snak, index: number) => {
    const label = propertyLabel(snak);
    return (
      <li key={index} data-property={snak.property.id} className="[overflow-wrap:anywhere]">
        {label.text ? <span lang={label.lang}>{label.text}: </span> : null}
        <DisclosedValue snak={snak} related={related} locale={locale} link={link} />
      </li>
    );
  };
  const inspect = inspection && (
    <LiteraryAssertionInspection
      locale={locale}
      holder={inspection.holder}
      candidate={inspection.candidate}
      property={propertyLabel(statement).text || m.subject_value_unlabelled({}, o)}
      statement={statement.id}
    />
  );
  const references = statement.references.length > 0 && (
    <>
      <ol className="space-y-3 border-s border-border ps-3 text-sm">
        {statement.references.map((reference, index) => (
          <li key={index}>
            <ul className="space-y-1">{reference.parts.map(part)}</ul>
          </li>
        ))}
      </ol>
      {groupInspection && inspect}
    </>
  );
  return (
    <div
      id={focusId ? literaryFocusId(focusId) : undefined}
      tabIndex={focusId ? -1 : undefined}
      data-statement-id={statement.id}
      className="min-w-0 space-y-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      {showValue && <DisclosedValue snak={statement} related={related} locale={locale} link={link} />}
      {statement.qualifiers.length > 0 && (
        <ul className="space-y-1 border-l border-border pl-3 text-sm">{statement.qualifiers.map(part)}</ul>
      )}
      {membership &&
        !statement.qualifiers.some((snak) => ['schema:position', 'wdt:P1545'].includes(snak.property.id)) && (
          <p className="text-sm text-muted-foreground">{m.literary_grain_position_unknown({}, o)}</p>
        )}
      {showReferences
        ? references
        : references && (
            <details className="min-w-0 text-sm">
              <NativeDisclosureSummary className={literaryStyle.disclosure}>
                {m.subject_sources({}, o)}
              </NativeDisclosureSummary>
              {references}
            </details>
          )}
      {!groupInspection && inspect}
    </div>
  );
}
