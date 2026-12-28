import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { type StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';
import {
  catalogueFileCreateGrain,
  catalogueFileCreateHolder,
  catalogueFileCreateHashNotice,
  catalogueFileCreateUnsupported,
  type CatalogueFileCreateHolder,
  type CatalogueFileCreateItem,
} from './catalogue-file-create';
import type { Release } from '@rezics/definitions';

const actionClass = 'ui-control';

export function CatalogueFileStatementSummary(props: Parameters<typeof StatementSummary>[0]) {
  const o = { locale: props.locale as never };
  const notice = catalogueFileCreateHashNotice(
    props.read.release,
    props.read.public.subject.type,
    props.statement.property.id,
  );
  return (
    <StatementSummary
      {...props}
      notice={
        notice === 'hash' ? (
          <p className="text-sm text-muted-foreground">{m.catalogue_file_hash_statement({}, o)}</p>
        ) : notice === 'codec' ? (
          <p className="text-sm text-muted-foreground">{m.catalogue_file_unknown_codec({}, o)}</p>
        ) : null
      }
    />
  );
}

export function CatalogueFileCreateReview({
  item,
  holders,
  release,
  locale,
  stale,
  editTerm,
  factsId,
  onJump,
}: {
  item: CatalogueFileCreateItem;
  holders: readonly CatalogueFileCreateHolder[];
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
  const grain = catalogueFileCreateGrain(release, item.type);
  const read: StatementFieldsRead = {
    release,
    source: null,
    public: { subject: { type: item.type }, related: {} },
  };
  const withdrawn = catalogueFileCreateUnsupported(item, release);
  return (
    <section
      data-catalogue-file-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.catalogue_file_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.catalogue_file_create_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.catalogue_file_create_review_intro({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.catalogue_file_create_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            {typeLabel.text ? <span lang={typeLabel.lang ?? undefined}>{typeLabel.text}</span> : item.type}
          </h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={actionClass}
            onClick={() => onJump('create-type')}
          >
            {m.catalogue_file_create_review_open({ field: m.catalogue_file_create_review_type({}, o) }, o)}
          </Button>
        </div>
        {typeMeaning.text ? (
          <p lang={typeMeaning.lang ?? undefined} className="text-sm text-muted-foreground">
            {typeMeaning.text}
          </p>
        ) : grain === 'file' ? (
          <p>{m.catalogue_file_create_file_grain({}, o)}</p>
        ) : grain === 'group' ? (
          <p>{m.catalogue_file_create_group_grain({}, o)}</p>
        ) : null}
        <p className="text-sm text-muted-foreground">{m.catalogue_file_create_identity({}, o)}</p>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.catalogue_file_create_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="font-semibold">{m.catalogue_file_create_review_facts({}, o)}</h3>
        {!Object.keys(item.statements).length && <p>{m.catalogue_terms_review_none({}, o)}</p>}
        {Object.entries(item.statements).map(([property, rows]) => {
          const label = pickText(release.properties[property]?.labels ?? {}, locale);
          const sameProperty = holders.filter((holder) => holder.property === property);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || property}
              </ContentItemHeading>
              {!release.types[item.type]?.properties.includes(property) && (
                <p role="status" className="text-sm">
                  {m.catalogue_file_create_review_unsupported({}, o)}
                </p>
              )}
              {rows.map((statement, index) => {
                const holder = sameProperty[index];
                const target = holder ? catalogueFileCreateHolder(holder.key) : factsId;
                return (
                  <div key={holder?.key ?? index} className="min-w-0 space-y-2">
                    <CatalogueFileStatementSummary statement={statement} read={read} locale={locale} />
                    <Button type="button" variant="outline" className={actionClass} onClick={() => onJump(target)}>
                      {m.catalogue_file_create_review_open({ field: label.text || property }, o)}
                    </Button>
                  </div>
                );
              })}
            </ContentItemFrame>
          );
        })}
        {!!withdrawn.length && (
          <p role="status" className="text-sm">
            {m.catalogue_file_create_review_unsupported({}, o)}{' '}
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
