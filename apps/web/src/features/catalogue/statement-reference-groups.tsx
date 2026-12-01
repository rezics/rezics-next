import type { ReactNode } from 'react';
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
}: {
  references: readonly { parts: readonly T[] }[];
  locale: string;
  label: (property: string) => Label;
  value: (part: T) => ReactNode;
  identity?: (index: number) => GroupIdentity;
  emptyGroup?: string;
}) {
  if (!references.length) return null;
  const o = { locale: locale as never };
  return (
    <ol className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {references.map((group, index) => {
        const address = identity?.(index);
        return (
          <li
            key={address?.id ?? index}
            data-reference-id={address?.id}
            className="min-w-0 space-y-1 border-s-2 border-border ps-3"
          >
            <p className="text-muted-foreground">
              {m.correction_references({}, o)} {index + 1}
            </p>
            {group.parts.length ? (
              <ul className="min-w-0 space-y-1">
                {group.parts.map((part, partIndex) => {
                  const id = part.property.id;
                  const display = label(id);
                  const partId = address?.parts[partIndex];
                  return (
                    <li key={partId ?? partIndex} data-part-id={partId} className="min-w-0">
                      <span lang={display.lang ?? undefined}>{display.text || id}: </span>
                      <code className="break-all">{id}</code>
                      {value(part)}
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
