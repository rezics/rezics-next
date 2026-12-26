import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, type ReactNode } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';

type Label = { text: string; lang?: string | null | undefined };
type GroupIdentity = { id: string | undefined; parts: readonly string[] };

/** Read-only citation details. The caller supplies the admitted values and their renderer. */
export function StatementReferenceGroups<T extends { property: { id: string } }>({
  references,
  locale,
  label,
  value,
  identity,
  emptyGroup,
  showPropertyIds = true,
}: {
  references: readonly { parts: readonly T[] }[];
  locale: string;
  label: (property: string) => Label;
  value: (part: T) => ReactNode;
  identity?: (index: number) => GroupIdentity;
  emptyGroup?: string;
  showPropertyIds?: boolean;
}) {
  const scope = useId();
  if (!references.length) return null;
  const o = { locale: locale as never };
  const title = m.correction_references({}, o);
  return (
    <ol aria-label={title} className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {references.map((group, index) => {
        const address = identity?.(index);
        const heading = `${scope}-citation-${index}`;
        const fields = new Map(group.parts.map(({ property }) => [property.id, label(property.id)]));
        const ids = [...fields.keys()];
        const namedFields = showPropertyIds
          ? [...fields].filter(([id, display]) => display.text && display.text !== id)
          : [];
        return (
          <li key={address?.id ?? index} data-reference-id={address?.id} className="min-w-0 space-y-1">
            <p id={heading} className="font-medium text-muted-foreground">
              {title}
              {references.length > 1 && ` ${index + 1}`}
            </p>
            {group.parts.length ? (
              <ul aria-labelledby={heading} className="min-w-0 divide-y divide-border">
                {group.parts.map((part, partIndex) => {
                  const id = part.property.id;
                  const display = fields.get(id)!;
                  const partId = address?.parts[partIndex];
                  const term = `${heading}-field-${partIndex}`;
                  const named = display.text && display.text !== id;
                  return (
                    <li
                      key={partId ?? partIndex}
                      data-part-id={partId}
                      className="group/citation flex min-w-0 flex-wrap items-start gap-x-2 py-1"
                    >
                      {named ? (
                        <>
                          <span
                            id={term}
                            role="term"
                            lang={display.lang ?? undefined}
                            dir="auto"
                            className="font-medium group-has-[a]/citation:pt-2 md:pointer-fine:group-has-[a]/citation:pt-0.5"
                          >
                            {display.text}:{' '}
                          </span>
                        </>
                      ) : (
                        <span id={term} role="term" aria-label={shortenIdentifier(id, ids)}>
                          <ResourceIdentifier
                            value={id}
                            label={m.identifiers_inspect_property({}, o)}
                            peers={ids}
                            locale={locale}
                          />
                        </span>
                      )}
                      <div
                        role="definition"
                        aria-labelledby={`${heading} ${term}`}
                        className="min-w-0 flex-1 [&_a]:inline-block [&_a]:min-h-11 [&_a]:max-w-full [&_a]:py-2 [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring md:pointer-fine:[&_a]:min-h-7 md:pointer-fine:[&_a]:py-0.5"
                      >
                        {value(part)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-muted-foreground">{emptyGroup ?? m.facts_reuse_empty({}, o)}</p>
            )}
            {namedFields.length > 0 && (
              <details className="text-xs text-muted-foreground">
                <NativeDisclosureSummary className="min-h-9">
                  {m.catalogue_creation_technical_details({}, o)}
                </NativeDisclosureSummary>
                {namedFields.map(([id, display]) => (
                  <p key={id}>
                    <span lang={display.lang ?? undefined}>{display.text}</span>{' '}
                    <ResourceIdentifier full value={id} label={display.text} locale={locale} />
                  </p>
                ))}
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}
