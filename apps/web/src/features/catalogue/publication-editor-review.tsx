import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { CreateTermsReview } from './create-terms-review';
import type { StatementFieldsRead } from './statement-editor-view';
import { ResourceDetails } from '../../resource-details';
import { IdentifierDetail } from '../../resource-identifier';
import { bookCountProperty } from './statement-edit-application';
import { StatementSummary } from './statement-summary';
import type { PublicationItem, PublicationProfile } from './publication-editor';
import {
  publicationFactId,
  publicationTermControl,
  publicationWorkId,
  type PublicationFactRow,
  type PublicationTerm,
} from './publication-editor-guidance';

const actionClassName = 'ui-control text-center';

export function PublicationReview({
  id,
  item,
  profile,
  relation,
  workDetail,
  changeWorkId,
  terms,
  facts,
  read,
  locale,
  onEdit,
  disabled = false,
}: {
  id: string;
  item: PublicationItem;
  profile: PublicationProfile;
  relation: string;
  workDetail?: string;
  changeWorkId?: string | undefined;
  terms: PublicationTerm[];
  facts: PublicationFactRow[];
  read: StatementFieldsRead;
  locale: string;
  onEdit: (target: string) => void;
  disabled?: boolean;
}) {
  const o = { locale: locale as never };
  const name = (property: string) => pickText(read.release.properties[property]?.labels ?? {}, locale);
  const workStatement = item.statements[relation]?.[0];
  const reviewedFacts = Object.entries(item.statements).flatMap(([property, statements]) => {
    if (property === relation) return [];
    const rows = facts.filter((row) => row.statement.property.id === property);
    return statements.map((statement, index) => ({
      property,
      statement,
      target: publicationFactId(id, rows[index]?.key ?? `${property}-${index}`),
    }));
  });
  return (
    <ContentItemFrame as="div" className="min-w-0 space-y-5 bg-transparent">
      <ContentItemHeading
        id={`${id}-whole-review`}
        tabIndex={-1}
        className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.publication_review({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">
        {profile.id === 'bf:Instance' && reviewedFacts.some(({ property }) => bookCountProperty(property))
          ? m.book_count_publication({}, o)
          : m.publication_review_intro({}, o)}
      </p>
      <section className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-center gap-x-2">
          <ContentItemHeading level={3} lang={profile.labelLang ?? undefined} className="text-lg font-semibold">
            {profile.label}
          </ContentItemHeading>
          <ResourceDetails label={m.catalogue_creation_technical_details({}, o)} locale={locale}>
            <dl>
              <IdentifierDetail label={m.catalogue_creation_type_id({}, o)} value={profile.id} locale={locale} />
            </dl>
          </ResourceDetails>
        </div>
        <p>{m.publication_independent({}, o)}</p>
        {profile.description && (
          <p lang={profile.descriptionLang ?? undefined} className="text-sm text-muted-foreground">
            {profile.description}
          </p>
        )}
      </section>
      <CreateTermsReview
        terms={item}
        heading={m.catalogue_create_terms({}, o)}
        locale={locale}
        editTerm={(language, field) => {
          const term = terms.find((row) => row.language.trim() === language);
          return term && !disabled ? () => onEdit(publicationTermControl(id, field, term.id)) : undefined;
        }}
      />
      {workStatement && (
        <section className="min-w-0 space-y-3 border-t border-border pt-4">
          <ContentItemHeading level={3} lang={name(relation).lang ?? undefined} className="text-base font-semibold">
            {m.publication_work_link({}, o)} · {name(relation).text || relation}
          </ContentItemHeading>
          <StatementSummary
            labelled
            statement={workStatement}
            read={read}
            locale={locale}
            notice={workDetail && <bdi className="line-clamp-2 wrap-anywhere">{workDetail}</bdi>}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              className={actionClassName}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => onEdit(publicationWorkId(id))}
            >
              {m.publication_edit({}, o)}
            </Button>
            {changeWorkId && (
              <Button
                className={actionClassName}
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => onEdit(changeWorkId)}
              >
                {m.publication_change_work({}, o)}
              </Button>
            )}
          </div>
        </section>
      )}
      {reviewedFacts.map((entry) => (
        <section key={`${entry.property}-${entry.target}`} className="min-w-0 space-y-3 border-t border-border pt-4">
          <ContentItemHeading
            level={3}
            lang={name(entry.property).lang ?? undefined}
            className="text-base font-semibold"
          >
            {name(entry.property).text || entry.property}
          </ContentItemHeading>
          <StatementSummary labelled statement={entry.statement} read={read} locale={locale} />
          <Button
            disabled={disabled}
            className={actionClassName}
            type="button"
            variant="outline"
            onClick={() => onEdit(entry.target)}
          >
            {m.publication_edit({}, o)}
          </Button>
        </section>
      ))}
    </ContentItemFrame>
  );
}
