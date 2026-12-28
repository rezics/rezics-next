import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { type StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';
import {
  conceptCreateHolder,
  conceptCreateUnsupported,
  conceptGrain,
  type ConceptCreateHolder,
  type ConceptCreateItem,
} from './concept-create';
import type { Release } from '@rezics/definitions';

const actionClass = 'ui-control';

export { StatementSummary as ConceptStatementSummary } from './statement-summary';

export function ConceptCreateReview({
  item,
  holders,
  release,
  locale,
  stale,
  editTerm,
  factsId,
  onJump,
}: {
  item: ConceptCreateItem;
  holders: readonly ConceptCreateHolder[];
  release: Release;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  factsId: string;
  onJump: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const typeLabel = pageText(release.types[item.type]?.labels, locale);
  const typeMeaning = pageText(release.types[item.type]?.descriptions, locale);
  const grain = conceptGrain(release, item.type);
  const grainLabel = grain === 'scheme' ? m.concept_create_grain_scheme({}, o) : m.concept_create_grain_concept({}, o);
  const read: StatementFieldsRead = {
    release,
    source: null,
    public: { subject: { type: item.type }, related: {} },
  };
  const withdrawn = conceptCreateUnsupported(item, release);
  const statements = item.statements ?? {};
  return (
    <section
      data-concept-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.concept_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.concept_create_review_title({}, o)}
      </ContentItemHeading>

      {stale && (
        <p role="status" className="text-sm">
          {m.concept_create_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold" lang={typeLabel.lang ?? undefined}>
            {typeLabel.text || item.type}
          </h3>
          <Button type="button" variant="outline" className={actionClass} onClick={() => onJump('create-type')}>
            {m.rw_catalogue_change({}, o)}
          </Button>
        </div>
        <NativeDisclosure className="text-sm text-muted-foreground" label={m.concept_create_review_type({}, o)}>
          {grainLabel !== typeLabel.text && <p>{grainLabel}</p>}
          {typeMeaning.text && (
            <p lang={typeMeaning.lang ?? undefined} className="text-sm text-muted-foreground">
              {typeMeaning.text}
            </p>
          )}
          <p>
            <code className="break-all">{item.type}</code>
          </p>
        </NativeDisclosure>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.concept_create_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="font-semibold">{m.concept_create_review_facts({}, o)}</h3>
        {!Object.keys(statements).length && <p>{m.catalogue_create_review_terms_only({}, o)}</p>}
        {Object.entries(statements).map(([property, rows]) => {
          const label = pickText(release.properties[property]?.labels ?? {}, locale);
          const sameProperty = holders.filter((holder) => holder.property === property);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || property}
              </ContentItemHeading>
              {!release.types[item.type]?.properties.includes(property) && (
                <p role="status" className="text-sm">
                  {m.concept_create_review_unsupported({}, o)}
                </p>
              )}
              {rows.map((statement, index) => {
                const holder = sameProperty[index];
                const target = holder ? conceptCreateHolder(holder.key) : factsId;
                return (
                  <div key={holder?.key ?? index} className="min-w-0 space-y-2">
                    <StatementSummary statement={statement} read={read} locale={locale} />
                    <Button type="button" variant="outline" className={actionClass} onClick={() => onJump(target)}>
                      {m.facts_edit_field({}, o)}
                    </Button>
                  </div>
                );
              })}
            </ContentItemFrame>
          );
        })}
        {!!withdrawn.length && (
          <p role="status" className="text-sm">
            {m.concept_create_review_unsupported({}, o)}{' '}
            {withdrawn.map((property) => (
              <code key={property} className="me-2 break-all">
                {property}
              </code>
            ))}
          </p>
        )}
      </div>
    </section>
  );
}
