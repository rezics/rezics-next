import { ResourceDetails } from '../../resource-details';
import { CreateReviewEdit, CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { type StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';
import {
  musicContextCreateHolder,
  musicContextCreateUnsupported,
  type MusicContextCreateHolder,
  type MusicContextCreateItem,
} from './music-context-create';
import type { Release } from '@rezics/definitions';

export { StatementSummary as MusicContextStatementSummary } from './statement-summary';

export function MusicContextCreateReview({
  item,
  holders,
  release,
  locale,
  stale,
  editTerm,
  factsId,
  onJump,
}: {
  item: MusicContextCreateItem;
  holders: readonly MusicContextCreateHolder[];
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
  const read: StatementFieldsRead = {
    release,
    source: null,
    public: { subject: { type: item.type }, related: {} },
  };
  const withdrawn = musicContextCreateUnsupported(item, release);
  return (
    <section
      data-music-context-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.music_context_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.music_context_create_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.music_context_create_review_intro({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.music_context_create_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">{m.music_context_create_review_type({}, o)}</h3>
          <CreateReviewEdit
            label={`${m.facts_review_open_field({}, o)} · ${m.music_context_create_review_type({}, o)}`}
            edit={() => onJump('create-type')}
          />
        </div>
        <p lang={typeLabel.lang ?? undefined}>{typeLabel.text || item.type}</p>
        {typeMeaning.text && (
          <p lang={typeMeaning.lang ?? undefined} className="text-sm text-muted-foreground">
            {typeMeaning.text}
          </p>
        )}
        <ResourceDetails label={m.catalogue_creation_type_id({}, o)} locale={locale}>
          <code className="select-all break-all">{item.type}</code>
        </ResourceDetails>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.music_context_create_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="font-semibold">{m.music_context_create_review_facts({}, o)}</h3>
        {!Object.keys(item.statements).length && <p>{m.catalogue_create_review_terms_only({}, o)}</p>}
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
                  {m.music_context_create_review_unsupported({}, o)}
                </p>
              )}
              {rows.map((statement, index) => {
                const holder = sameProperty[index];
                const target = holder ? musicContextCreateHolder(holder.key) : factsId;
                return (
                  <div key={holder?.key ?? index} className="min-w-0 space-y-2">
                    <StatementSummary statement={statement} read={read} locale={locale} />
                    <CreateReviewEdit
                      label={`${m.facts_review_open_field({}, o)} · ${label.text || property} · ${index + 1}`}
                      edit={() => onJump(target)}
                    />
                  </div>
                );
              })}
            </ContentItemFrame>
          );
        })}
        {!!withdrawn.length && (
          <p role="status" className="text-sm">
            {m.music_context_create_review_unsupported({}, o)}{' '}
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
