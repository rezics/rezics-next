import type { ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../../resource-identifier';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { StatementReferenceGroups } from './statement-reference-groups';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { PartValue, type StatementFieldsRead } from './statement-editor-view';
import type { SnakInput, StatementInput } from './statement-editor';
import { gameUuid } from './game-profile';

function asRank(rank: string | undefined): NonNullable<StatementInput['rank']> {
  return rank === 'preferred' ? 'preferred' : 'normal';
}

function rankLabel(rank: string | undefined, locale: string) {
  const o = { locale: locale as never };
  return rank === 'preferred'
    ? m.candidate_rank_preferred({}, o)
    : rank === 'deprecated'
      ? m.changes_rank_deprecated({}, o)
      : m.candidate_rank_normal({}, o);
}

function itemId(value: SnakInput['value']): string | undefined {
  return value.type === 'value' && typeof value.content === 'string' && gameUuid.test(value.content)
    ? value.content
    : undefined;
}

/** Current selected Game classification: native identity, rank, qualifiers and grouped evidence. */
export function GameClassificationAssertion({
  statement,
  rank,
  read,
  locale,
  missing,
  compact = false,
  action,
}: {
  compact?: boolean;
  action?: ReactNode;
  statement: StatementInput | SnakInput | null | undefined;
  rank?: string | undefined;
  read: StatementFieldsRead;
  locale: string;
  missing: string;
}) {
  const o = { locale: locale as never };
  if (!statement) return <p className="text-sm text-muted-foreground">{missing}</p>;
  const shownRank = rank ?? ('rank' in statement ? (statement.rank as string | undefined) : undefined) ?? 'normal';
  const current: StatementInput =
    'references' in statement
      ? {
          property: { id: statement.property.id },
          value: statement.value,
          qualifiers: statement.qualifiers ?? [],
          references: statement.references.map((reference) => ({ parts: reference.parts })),
          rank: asRank(shownRank),
        }
      : {
          property: { id: statement.property.id },
          value: statement.value,
          qualifiers: [],
          references: [],
          rank: asRank(shownRank),
        };
  const target = itemId(current.value);
  const related = target ? read.public.related[target] : undefined;
  const named = target && related?.type && related.labels && pickText(related.labels, locale).text;
  const citations = (
    <StatementReferenceGroups
      references={current.references}
      locale={locale}
      label={(id) => pickText(read.release.properties[id]?.labels ?? {}, locale)}
      value={(part) => <PartValue part={part} read={read} locale={locale} />}
    />
  );
  return (
    <div className={compact ? 'min-w-0 space-y-1 wrap-anywhere' : 'min-w-0 space-y-3 wrap-anywhere'}>
      <div className="flex min-w-0 items-center justify-between gap-1 text-base leading-relaxed">
        <div className="min-w-0 flex-1">
          {target && !related ? (
            m.candidate_value_unavailable({}, o)
          ) : (
            <PartValue part={current} read={read} locale={locale} />
          )}
        </div>
        {target && related?.type && related.labels && named && (
          <CorrectionIdentityDetails
            subject={{ id: target, type: related.type, labels: related.labels, aliases: {}, descriptions: {} }}
            locale={locale}
          />
        )}
        {action}
      </div>
      {target && !named && related && (
        <ResourceIdentifier value={target} label={m.game_classification_target({}, o)} locale={locale} />
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <p className="text-sm">
          {m.candidate_rank({}, o)}: {rankLabel(shownRank, locale)}
        </p>
        {compact && current.references.length > 0 && (
          <NativeDisclosure
            label={m.subject_sources({}, o) + ' (' + current.references.length + ')'}
            className="w-full scroll-mb-24"
            onToggle={({ currentTarget }) => {
              if (currentTarget.open) currentTarget.scrollIntoView?.({ block: 'nearest' });
            }}
          >
            {citations}
          </NativeDisclosure>
        )}
      </div>
      <dl className="min-w-0 space-y-2 text-sm">
        {(current.qualifiers ?? []).map((part, index) => {
          const label = pickText(read.release.properties[part.property.id]?.labels ?? {}, locale);
          return (
            <div key={index} className="min-w-0 space-y-1">
              <dt className="text-muted-foreground" lang={label.lang ?? undefined}>
                {label.text || m.subject_value_unlabelled({}, o)}:{' '}
              </dt>
              <dd className="min-w-0">
                <PartValue part={part} read={read} locale={locale} />
              </dd>
            </div>
          );
        })}
      </dl>
      {!compact && citations}
    </div>
  );
}

export function GameClassificationReuseNotes({
  copies,
  drafts,
  read,
  locale,
}: {
  copies: { holder: string; sourceProperty: string; index: number }[];
  drafts: { holder?: string; property: string; statement: StatementInput }[];
  read: StatementFieldsRead;
  locale: string;
}) {
  const o = { locale: locale as never };
  if (!copies.length) return null;
  return (
    <ul className="min-w-0 list-disc space-y-1 ps-5 text-sm">
      {copies.map((copy) => {
        const draft = drafts.find((item) => (item.holder ?? item.property) === copy.holder);
        const field =
          pageText(read.release.properties[draft?.property ?? copy.holder]?.labels, locale).text ||
          draft?.property ||
          copy.holder;
        const source =
          pageText(read.release.properties[copy.sourceProperty]?.labels, locale).text || copy.sourceProperty;
        const remaining = (draft?.statement.references.length ?? 0) - 1;
        return (
          <li key={`${copy.holder}:${copy.index}`}>
            {m.game_classification_reused_group({ number: copy.index + 1, field, source }, o)}
            {remaining > 0 ? ` ${m.game_classification_retained_groups({ field }, o)}` : ''}
          </li>
        );
      })}
    </ul>
  );
}
