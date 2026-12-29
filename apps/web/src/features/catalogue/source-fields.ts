import type { SubjectRead } from '@rezics/client';
import type { SelectedFact } from '@rezics/composition';
import { catalogueWebUrl, isGameDestinationProperty } from '@rezics/definitions/contract';
import type { Related } from '../../subject/read-contract';
import { isRecord, type pageText, type Snak, type Stmt } from '../pages/reading-values';
import { watchDestinations, watchEvidence, type WatchEvidence } from './watch-evidence';

type Label = ReturnType<typeof pageText>;
export type SourcePart = { label: Label; snak: Snak & WatchEvidence; partial?: boolean };
export type SourceFact = {
  /** A local return to a displayed value. Omitted for hidden facts and footer-only resources. */
  readingAnchor?: string;
  communityChoice?: 'inherit' | 'replace';
  synopsis?: { text: string; language: string };
  statement?: string;
  selection?: SelectedFact;
  correctionHref?: string;
  snak: Snak & WatchEvidence;
  display?: 'document' | 'media';
  qualifiers: SourcePart[];
  citations: SourcePart[][];
};
export type SourceField = {
  property: string;
  label: Label;
  facts: SourceFact[];
  compareHref?: string;
};

export type FactInspection =
  | { state: 'changed'; target: SelectedFact }
  | {
      state: 'fact';
      target: SelectedFact;
      title: string;
      field: string;
      fact: SourceFact;
      related: SubjectRead['related'];
    };

const literalTypes = new Set(['string', 'external-id', 'url', 'monolingualtext', 'time', 'quantity', 'wikibase-item']);

function presentable(snak: Snak, related: Related): boolean {
  if (snak.value.type !== 'value') return true;
  if (!literalTypes.has(snak.property.data_type)) return false;
  const content = snak.value.content;
  if (snak.property.data_type === 'wikibase-item')
    return (
      typeof content === 'string' &&
      Object.hasOwn(related, content) &&
      Object.values(related[content]?.labels ?? {}).some((label) => typeof label === 'string' && !!label.trim())
    );
  if (snak.property.data_type === 'url') return typeof content === 'string' && !!catalogueWebUrl(content);
  return typeof content === 'string' || isRecord(content);
}

/** Rank, language, access and spoiler selection belong to the caller. Never expose document or media locators. */
export function sourceFact(
  statement: Stmt,
  related: Related,
  labelFor: (property: string) => Label,
  preview = false,
  watches = statement.property.id === 'rezics:watchUrl' ? watchDestinations([statement]) : undefined,
): SourceFact[] {
  const type = statement.property.data_type;
  const display = type === 'document' || type === 'media' ? type : undefined;
  if (!display && !presentable(statement, related)) return [];
  const parts = (values: Snak[]) =>
    values.flatMap((snak): SourcePart[] =>
      presentable(snak, related)
        ? [
            {
              label: labelFor(snak.property.id),
              snak: watchEvidence({ property: snak.property, value: snak.value }, watches),
            },
          ]
        : [],
    );
  return [
    {
      statement: statement.id,
      snak: watchEvidence(
        {
          property: statement.property,
          value: display && statement.value.type === 'value' ? { type: 'somevalue' } : statement.value,
        },
        watches,
      ),
      ...(display ? { display } : {}),
      qualifiers: parts(statement.qualifiers.filter((snak) => snak.property.id !== 'rezics:spoilerLevel')),
      citations: statement.references.flatMap(({ parts: group }) => {
        const shown = parts(
          group.filter(
            ({ property }) =>
              !preview || (!isGameDestinationProperty(property.id) && property.id !== 'rezics:purchaseUrl'),
          ),
        );
        if (!shown.length) return [];
        // A visible subset must not be equated with another record that happens to share those parts.
        if (shown.length !== group.length) shown[0]!.partial = true;
        return [shown];
      }),
    },
  ];
}
