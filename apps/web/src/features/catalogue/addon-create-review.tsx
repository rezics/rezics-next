import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { addonBase, addonFields } from './addon-profile';
import { addonBaseElementId, addonFactElementId, type AddonCapturedHolder } from './addon-create-address';
import { addonIncludedBase, addonUnsupportedProperties } from './addon-create-review-model';
import type { GameItem } from './game-profile';
import type { StatementFieldsRead } from './statement-editor-view';
import { StatementSummary } from './statement-summary';

const wrap = 'ui-control';

function holderFor(
  property: string,
  index: number,
  captured: readonly AddonCapturedHolder[],
): AddonCapturedHolder | undefined {
  return captured.filter((holder) => holder.property === property)[index];
}

export function AddonCreateReview({
  item,
  captured,
  release,
  locale,
  stale,
  editTerm,
  suggested,
  chosen,
  factsId,
  onJump,
}: {
  item: GameItem;
  captured: readonly AddonCapturedHolder[];
  release: Release;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  suggested: SubjectRead | null;
  chosen: SubjectRead | undefined;
  factsId: string;
  onJump: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const typeLabel = pageText(release.types[item.type]?.labels, locale);
  const typeMeaning = pageText(release.types[item.type]?.descriptions, locale);
  const context: StatementFieldsRead = {
    release,
    source: null,
    public: { related: {}, subject: { type: item.type } },
  };
  const included = addonIncludedBase(item.statements, chosen?.subject ?? suggested?.subject);
  const includedTarget =
    included?.statement.value.type === 'value' ? String(included.statement.value.content) : undefined;
  const suggestionShown = suggested && suggested.subject.id !== includedTarget;
  const withdrawn = addonUnsupportedProperties(release, item.statements);
  const admitted = addonFields(release);
  return (
    <section
      data-addon-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.addon_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.addon_create_review_title({}, o)}
      </ContentItemHeading>
      {stale && (
        <p role="status" className="text-sm">
          {m.addon_create_review_stale({}, o)}
        </p>
      )}
      <NativeDisclosure
        label={
          <span>
            {m.addon_create_review_type({}, o)} ·{' '}
            <bdi lang={typeLabel.lang ?? undefined}>{typeLabel.text || item.type}</bdi>
          </span>
        }
      >
        {typeMeaning.text && (
          <p className="text-sm text-muted-foreground" lang={typeMeaning.lang ?? undefined}>
            {typeMeaning.text}
          </p>
        )}
        {typeLabel.text && typeLabel.text !== item.type && (
          <ResourceIdentifier full value={item.type} label={m.addon_create_review_type({}, o)} locale={locale} />
        )}
      </NativeDisclosure>
      <CreateTermsReview
        terms={item}
        heading={m.addon_create_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.addon_create_review_base({}, o)}</h3>
        {included ? (
          <ContentItemFrame as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
            <p>{m.addon_create_review_base_included({}, o)}</p>
            <StatementSummary
              statement={included.statement}
              read={context}
              locale={locale}
              primary={
                included.subject ? (
                  <p
                    className="text-base font-medium"
                    lang={pageText(included.subject.labels, locale).lang ?? undefined}
                  >
                    {pageText(included.subject.labels, locale).text || m.subject_value_unlabelled({}, o)}
                  </p>
                ) : undefined
              }
            />
            {included.subject && (
              <NativeDisclosure label={m.profile_work_reference_details({}, o)}>
                <ResourceIdentifier
                  full
                  value={included.subject.id}
                  label={m.specialist_identity_subject_id({}, o)}
                  locale={locale}
                />{' '}
                · <code>{included.subject.type}</code>
              </NativeDisclosure>
            )}
            {!admitted.includes(addonBase) && (
              <p role="status" className="text-sm">
                {m.addon_create_review_unsupported({}, o)}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              className={wrap}
              onClick={() => {
                const holder = holderFor(addonBase, 0, captured);
                onJump(holder ? `${addonBaseElementId(holder.key)}-fact` : factsId);
              }}
            >
              {m.addon_create_review_open({}, o)}
            </Button>
          </ContentItemFrame>
        ) : (
          <p>{m.addon_create_review_base_omitted({}, o)}</p>
        )}
        {suggestionShown && (
          <div className="text-sm text-muted-foreground">
            <p>
              {m.addon_create_review_suggestion({}, o)}{' '}
              <bdi>{pageText(suggested.subject.labels, locale).text || m.subject_value_unlabelled({}, o)}</bdi>
            </p>
            <NativeDisclosure label={m.profile_work_reference_details({}, o)}>
              <ResourceIdentifier
                full
                value={suggested.subject.id}
                label={m.specialist_identity_subject_id({}, o)}
                locale={locale}
              />{' '}
              · <code>{suggested.subject.type}</code>
            </NativeDisclosure>
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.addon_create_review_facts({}, o)}</h3>
        {Object.entries(item.statements ?? {})
          .filter(([property]) => property !== addonBase)
          .map(([property, rows]) => {
            const label = pickText(release.properties[property]?.labels ?? {}, locale);
            return (
              <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
                <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                  {label.text || property}
                </ContentItemHeading>
                {!admitted.includes(property) && (
                  <p role="status" className="text-sm">
                    {m.addon_create_review_unsupported({}, o)}
                  </p>
                )}
                {rows.map((statement, index) => {
                  const holder = holderFor(property, index, captured);
                  return (
                    <div key={holder?.key ?? index} className="min-w-0 space-y-2">
                      <StatementSummary statement={statement} read={context} locale={locale} />
                      <Button
                        type="button"
                        variant="outline"
                        className={wrap}
                        onClick={() => onJump(holder ? `${addonFactElementId(holder.key)}-fact` : factsId)}
                      >
                        {m.addon_create_review_open({}, o)}
                      </Button>
                    </div>
                  );
                })}
              </ContentItemFrame>
            );
          })}
      </div>
      {!!withdrawn.length && (
        <p className="text-sm text-muted-foreground">
          {m.addon_create_review_unsupported({}, o)}{' '}
          {withdrawn.map((id) => {
            const name = pickText(release.properties[id]?.labels ?? {}, locale);
            return (
              <span key={id} className="me-2" lang={name.lang ?? undefined}>
                {name.text || id}
              </span>
            );
          })}
        </p>
      )}
    </section>
  );
}
