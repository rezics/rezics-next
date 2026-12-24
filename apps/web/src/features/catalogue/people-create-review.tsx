import { ResourceDetails } from '../../resource-details';
import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import type { StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';
import type { PeopleItem, PeopleRead } from './people-profile';

const wrap = 'ui-control';

export function PeopleCreateReview({
  item,
  read,
  locale,
  stale,
  editTerm,
  onJump,
}: {
  item: PeopleItem;
  read: Extract<PeopleRead, { ok: true }>;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  onJump: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const profile = read.profiles.find((entry) => entry.id === item.type);
  const context: StatementFieldsRead = {
    release: read.release,
    source: null,
    public: { related: {}, subject: { type: item.type } },
  };
  return (
    <section
      data-people-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.people_profile_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.people_profile_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.people_profile_review_intro({}, o)}</p>
      <p className="text-sm text-muted-foreground">{m.people_profile_review_credit({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.people_profile_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">{m.people_profile_review_type({}, o)}</h3>
        <p lang={profile?.lang ?? undefined}>{profile?.label || item.type}</p>
        <ResourceDetails label={m.catalogue_creation_type_id({}, o)} locale={locale}>
          <code className="select-all break-all">{item.type}</code>
        </ResourceDetails>
        <Button type="button" variant="outline" className={wrap} onClick={() => onJump('create-type')}>
          {m.people_profile_review_open({}, o)}
        </Button>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.people_profile_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.people_profile_review_facts({}, o)}</h3>
        {Object.entries(item.statements ?? {}).map(([property, rows]) => {
          const label = pickText(read.release.properties[property]?.labels ?? {}, locale);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || property}
              </ContentItemHeading>
              {rows.map((statement, index) => (
                <StatementSummary key={index} statement={statement} read={context} locale={locale} />
              ))}
              <Button
                type="button"
                variant="outline"
                className={wrap}
                onClick={() => onJump(`people-fact-${property}`)}
              >
                {m.people_profile_review_open({}, o)}
              </Button>
            </ContentItemFrame>
          );
        })}
      </div>
    </section>
  );
}
