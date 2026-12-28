import type { ReactNode } from 'react';
import type { SelectedContext } from '@rezics/composition';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { Related, Subject } from '../../../subject/read-contract';
import { pageText, type PageLink, type Stmt } from '../../pages/shared';
import { SPOILER_PROPERTY } from '../../pages/values';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { literaryGrain, type LiteraryDefinitions } from '../literary-reader/model';
import { editionTranslatorProperty } from '../literary-reader/presentation';
import { LiteraryAssertionView, LiteraryStatus } from '../literary-reader/assertion';
import { editionTranslatorReturn } from './destinations';
import { creditAssertion } from './model';

export type EditionTranslatorScope = {
  definitions: LiteraryDefinitions;
  digest: string;
  state: 'admitted' | 'unsupported' | 'unavailable';
  realm: string | undefined;
  context: SelectedContext | undefined;
};

export function editionTranslatorScope(
  edition: Subject,
  catalogue: {
    definitions?: LiteraryDefinitions | undefined;
    digest?: string | undefined;
    directions?: readonly ReleasedRelationDirectionResult[] | undefined;
  },
  realm: string | undefined,
  context: SelectedContext | undefined,
): EditionTranslatorScope | undefined {
  const { definitions, digest, directions } = catalogue;
  if (
    !definitions ||
    !digest ||
    literaryGrain(edition.type, definitions) !== 'edition' ||
    !definitions.types[edition.type]?.properties.includes(editionTranslatorProperty) ||
    definitions.properties[editionTranslatorProperty]?.relation?.group !== 'credit'
  )
    return;
  const direction = directions?.find(
    (entry) => entry.property === editionTranslatorProperty && entry.direction === 'forward',
  );
  const state =
    direction?.state === 'admitted' && direction.release === digest
      ? 'admitted'
      : direction?.state === 'unsupported'
        ? 'unsupported'
        : 'unavailable';
  return { definitions, digest, state, realm, context };
}

export function EditionTranslatorCredit({
  edition,
  statement,
  related,
  scope,
  locale,
  link: Link,
  detailQualifiers,
}: {
  edition: Subject;
  statement: Stmt;
  related: Related;
  scope: EditionTranslatorScope;
  locale: string;
  link: PageLink;
  /** The reading page owns qualifiers and gathers all evidence in its Sources section. */
  detailQualifiers?: ((link: PageLink) => ReactNode) | undefined;
}) {
  const credit = creditAssertion({
    subject: edition.id,
    statement: statement.id,
    property: editionTranslatorProperty,
    assertion: statement,
  });
  if (!credit || statement.property.data_type !== 'wikibase-item')
    return <LiteraryStatus state="unavailable" locale={locale} />;

  const target = statement.value.type === 'value' ? statement.value.content : undefined;
  const selected =
    typeof target === 'string' && Object.hasOwn(related, target)
      ? editionTranslatorReturn(
          { id: edition.id, context: edition.context, label: pageText(edition.labels, locale).text },
          credit,
          scope.digest,
          locale,
          scope.realm,
          scope.context,
        )
      : undefined;
  const CreditLink: PageLink = ({ href, ...props }) => (
    <Link href={selected ? withSubjectVisitReturn(href, selected.address, locale) : href} {...props} />
  );
  return (
    <div data-slot="edition-translator-credit" className="space-y-2">
      <LiteraryAssertionView
        assertion={{
          statement: {
            ...statement,
            qualifiers: detailQualifiers
              ? []
              : statement.qualifiers.filter((part) => part.property.id !== SPOILER_PROPERTY),
            references: detailQualifiers ? [] : statement.references,
          },
          related,
        }}
        definitions={scope.definitions}
        locale={locale}
        link={CreditLink}
        focusId={selected?.focus}
      />
      {detailQualifiers?.(CreditLink)}
    </div>
  );
}
