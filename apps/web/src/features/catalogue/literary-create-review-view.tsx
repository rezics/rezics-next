import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { literaryFields, type LiteraryItem } from './literary-profile';
import { EditorFailure, type StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';

const wrap = 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]';

export function LiteraryCreateReview({
  item,
  release,
  locale,
  stale,
  editTerm,
  onJump,
  factId,
}: {
  item: LiteraryItem;
  release: Release;
  locale: string;
  stale: boolean;
  editTerm?: EditCreateTerm;
  onJump: (id: string) => void;
  factId: (property: string, index: number) => string;
}) {
  const o = { locale: locale as never };
  const typeLabel = pickText(release.types[item.type]?.labels ?? {}, locale);
  const admitted = literaryFields(release, item.type, locale).scalars;
  const context: StatementFieldsRead = {
    release,
    source: null,
    public: { related: {}, subject: { type: item.type } },
  };
  return (
    <section
      data-literary-create-review
      className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      aria-label={m.literary_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.literary_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.literary_review_intro({}, o)}</p>
      <p className="text-sm text-muted-foreground">{m.literary_review_grain({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.literary_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">{m.literary_review_type({}, o)}</h3>
        <p lang={typeLabel.lang ?? undefined}>{typeLabel.text || item.type}</p>
        <p>
          <code className="break-all">{item.type}</code>
        </p>
        <p className="text-sm text-muted-foreground">
          {m.literary_review_type_language({}, o)}:{' '}
          <span lang={typeLabel.lang ?? undefined}>{typeLabel.lang || locale}</span>
        </p>
        <Button type="button" variant="outline" className={wrap} onClick={() => onJump('create-type')}>
          {m.literary_review_open({}, o)}
        </Button>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.literary_review_terms({}, o)}
        locale={locale}
        {...(editTerm ? { editTerm } : {})}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.literary_review_facts({}, o)}</h3>
        {Object.entries(item.statements ?? {}).map(([property, rows]) => {
          const label = pickText(release.properties[property]?.labels ?? {}, locale);
          const supported = admitted.includes(property);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || property}
              </ContentItemHeading>
              {!supported && <EditorFailure locale={locale} reason="stale" />}
              {rows.map((statement, index) => (
                <div key={index} className="min-w-0 space-y-2">
                  <StatementSummary statement={statement} read={context} locale={locale} />
                  <Button
                    type="button"
                    variant="outline"
                    className={wrap}
                    onClick={() => onJump(factId(property, index))}
                  >
                    {m.literary_review_open({}, o)}
                  </Button>
                </div>
              ))}
            </ContentItemFrame>
          );
        })}
      </div>
    </section>
  );
}
