import { CreateReviewEdit, CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../../resource-identifier';
import { creditLabel, targetPeers } from './credit-fields';
import { m } from '../../paraglide/messages.js';
import { screenName, screenTarget, type ScreenItem } from './screen-profile';
import { StatementReadingProvider, useStatementReading, type StatementReadingPort } from './statement-reading';
import { StatementSummary, StatementTechnicalDetails } from './statement-summary';

const rowClass =
  'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-1 @lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] @lg:gap-x-4';
const editClass = 'col-start-2 row-span-2 row-start-1 self-start @lg:col-start-3 @lg:row-span-1';

export function ScreenCreateReview({
  item,
  picked = {},
  release,
  locale,
  stale,
  editTerm,
  onJump,
  factId,
}: {
  item: ScreenItem;
  picked?: Record<string, EntityPickerSubject>;
  release: Release;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  onJump: (id: string) => void;
  factId: (property: string, index: number) => string;
}) {
  const o = { locale: locale as never };
  const typeLabel = pickText(release.types[item.type]?.labels ?? {}, locale);
  const facts = Object.entries(item.statements ?? {}).flatMap(([property, rows]) =>
    rows.map((statement, index) => ({
      statement,
      id: factId(property, index),
      label: screenName(release, property, locale),
    })),
  );
  const reading = useStatementReading();
  // Resolve each prepared part independently, including role qualifiers and copied sources.
  const draftReading: StatementReadingPort = {
    renderValue(props) {
      const { property, value } = props.snak;
      if (property.data_type !== 'wikibase-item' || value.type !== 'value' || typeof value.content !== 'string')
        return reading.renderValue(props);
      const id = value.content;
      const target = picked[id];
      const type = target?.types.find((type) => screenTarget(release, property.id, type));
      const named = !!target?.title && !!type;
      const related = named ? { [id]: { labels: { [locale]: target.title }, type } } : {};
      const content = reading.renderValue({ ...props, related });
      const peers = targetPeers(target);
      if (named && !peers.length) return content;
      return (
        <span className="flex flex-wrap items-center gap-x-2">
          {content}
          <ResourceIdentifier value={id} peers={peers} locale={locale} />
        </span>
      );
    },
  };
  const title = m.screen_profile_review_title({}, o);
  const typeTitle = m.screen_profile_review_type({}, o);
  const open = m.screen_profile_review_open({}, o);
  return (
    <section
      data-screen-create-review
      className="@container min-w-0 space-y-4 border-t border-border pt-4 [overflow-wrap:anywhere]"
      aria-label={title}
    >
      <ContentItemHeading level={2} className="text-xl font-semibold">
        {title}
      </ContentItemHeading>
      {(item.type === 'schema:TVSeason' || item.type === 'schema:Episode') && (
        <p className="text-sm text-muted-foreground">{m.screen_profile_review_membership({}, o)}</p>
      )}
      {stale && (
        <p role="status" className="text-sm">
          {m.screen_profile_review_stale({}, o)}
        </p>
      )}
      <div className={rowClass + ' ps-3 pe-1 text-sm rounded-xl bg-muted/30'}>
        <span className="text-muted-foreground">{typeTitle}</span>
        <span className="col-start-1 @lg:col-start-2" lang={typeLabel.lang ?? undefined}>
          {typeLabel.text || item.type}
        </span>
        <div className={editClass}>
          <CreateReviewEdit label={open + ' · ' + typeTitle} edit={() => onJump('create-type')} />
        </div>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.screen_profile_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      {facts.length > 0 && (
        <StatementReadingProvider port={draftReading}>
          <div className="min-w-0 space-y-3">
            <h3 className="text-sm font-semibold">{m.screen_profile_review_facts({}, o)}</h3>
            <div className="min-w-0 divide-y divide-border/60 rounded-xl bg-muted/30 py-1 ps-3 pe-1">
              {facts.map(({ statement, id, label }) => {
                const detailId = 'screen-review-' + id;
                return (
                  <ContentItemFrame key={id} as="div" className={rowClass}>
                    <ContentItemHeading
                      level={4}
                      className="text-sm text-muted-foreground @lg:self-start @lg:pt-3"
                      lang={label.lang ?? undefined}
                    >
                      {label.text}
                    </ContentItemHeading>
                    <div
                      id={detailId}
                      className="min-w-0 col-start-1 @lg:col-start-2 [&_a]:underline [&_a]:underline-offset-4"
                    >
                      <StatementSummary
                        labelled
                        groupedDetails
                        qualifierLabel={(property) =>
                          creditLabel(property, locale) ?? screenName(release, property, locale).text
                        }
                        statement={statement}
                        read={{ release, source: null, public: { related: {}, subject: { type: item.type } } }}
                        locale={locale}
                      />
                    </div>
                    <div className={editClass}>
                      <CreateReviewEdit
                        label={open + ' · ' + label.text}
                        descriptionId={detailId}
                        edit={() => onJump(id)}
                      />
                    </div>
                  </ContentItemFrame>
                );
              })}
            </div>
          </div>
        </StatementReadingProvider>
      )}
      <NativeDisclosure label={m.catalogue_creation_technical_details({}, o)}>
        <p>
          {typeTitle} · <code>{item.type}</code> · {m.screen_profile_review_type_language({}, o)} ·{' '}
          {typeLabel.lang || locale}
        </p>
        {facts.map(({ statement, id }) => (
          <StatementTechnicalDetails key={id} statement={statement} release={release} locale={locale} />
        ))}
      </NativeDisclosure>
    </section>
  );
}
