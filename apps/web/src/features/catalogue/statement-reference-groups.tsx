import { useId, type ReactNode } from 'react';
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
        return (
          <li
            key={address?.id ?? index}
            data-reference-id={address?.id}
            className="min-w-0 space-y-1 border-s-2 border-border ps-3 focus-within:border-primary"
          >
            <p id={heading} className="font-semibold">
              {title} {index + 1}
            </p>
            {group.parts.length ? (
              <ul aria-labelledby={heading} className="@container/citation min-w-0 divide-y divide-border">
                {group.parts.map((part, partIndex) => {
                  const id = part.property.id;
                  const display = label(id);
                  const partId = address?.parts[partIndex];
                  const term = `${heading}-field-${partIndex}`;
                  const named = display.text && display.text !== id;
                  return (
                    <li
                      key={partId ?? partIndex}
                      data-part-id={partId}
                      className="flex min-w-0 flex-wrap items-baseline gap-x-2 py-1.5 @md/citation:grid @md/citation:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @md/citation:grid-rows-[auto_1fr] @md/citation:items-start @md/citation:gap-x-4"
                    >
                      {named ? (
                        <>
                          <span
                            id={term}
                            role="term"
                            lang={display.lang ?? undefined}
                            dir="auto"
                            className="font-medium"
                          >
                            {display.text}:{' '}
                          </span>
                          {showPropertyIds && (
                            <code dir="ltr" className="col-start-1 row-start-2 text-xs text-muted-foreground">
                              {id}
                            </code>
                          )}
                        </>
                      ) : (
                        <code id={term} role="term" dir="ltr" className="font-medium">
                          {id}
                        </code>
                      )}
                      <div
                        role="definition"
                        aria-labelledby={`${heading} ${term}`}
                        className="col-start-2 row-span-2 row-start-1 min-w-0 basis-full [&_a]:inline-block [&_a]:min-h-11 [&_a]:max-w-full [&_a]:py-2 [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring md:pointer-fine:[&_a]:min-h-7 md:pointer-fine:[&_a]:py-0.5"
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
          </li>
        );
      })}
    </ol>
  );
}
