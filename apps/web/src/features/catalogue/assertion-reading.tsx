import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import type { Release } from '@rezics/definitions';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { BookOpen, Check, Eye } from 'lucide-react';
import type { ReactNode } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { fieldLabel, type Snak, type Stmt } from '../pages/shared';
import { ReadingOverviewContext } from '../pages/reading-overview';
import { workQuantity } from '../pages/work-quantity';
import { StatementReferenceGroups } from './statement-reference-groups';

export function StatementChoice({ locale, number, selected }: { locale: string; number: number; selected?: boolean }) {
  return (
    <>
      {selected ? <Check aria-hidden /> : <Eye aria-hidden />}
      {m.graph_explore_statement_number({ number: String(number) }, { locale: locale as never })}
    </>
  );
}

export function currentFieldLabel(read: SubjectRead, release: Release, property: string, locale: string) {
  const label = pickText(release.properties[property]?.labels ?? read.related[property]?.labels ?? {}, locale);
  return label.text
    ? fieldLabel({ text: label.text, lang: label.lang ?? undefined }, locale)
    : { text: property, lang: undefined };
}

/** An ordinal is a reading aid only. Every link and focus target still uses the native statement ID. */
export function statementNumber(read: SubjectRead, statement: Stmt) {
  const statements = read.subject.statements[statement.property.id];
  if (!statements || statements.length < 2) return;
  const index = statements.findIndex((item) => item.id === statement.id);
  return index < 0 ? undefined : index + 1;
}

export function AssertionName({
  read,
  release,
  statement,
  locale,
}: {
  read: SubjectRead;
  release: Release;
  statement: Stmt;
  locale: string;
}) {
  const field = currentFieldLabel(read, release, statement.property.id, locale);
  const number = statementNumber(read, statement);
  return (
    <>
      <span lang={field.lang}>{field.text}</span>
      {number && <> · {m.graph_explore_statement_number({ number: String(number) }, { locale: locale as never })}</>}
    </>
  );
}

export function assertionTarget(statement: Stmt) {
  return statement.property.data_type === 'wikibase-item' &&
    statement.value.type === 'value' &&
    typeof statement.value.content === 'string'
    ? statement.value.content
    : undefined;
}

/** The caller owns admission, spoiler disclosure and native value rendering. */
export function AssertionReading({
  read,
  release,
  statement,
  locale,
  number,
  selected,
  inspectionId,
  action,
  inspect = false,
  detailed = inspect,
  value,
  identity,
}: {
  read: SubjectRead;
  release: Release;
  statement: Stmt;
  locale: string;
  number?: number | undefined;
  selected?: boolean;
  inspectionId?: string | undefined;
  action?: ReactNode;
  inspect?: boolean;
  detailed?: boolean;
  value: (part: Snak) => ReactNode;
  identity?: ReactNode;
}) {
  const o = { locale: locale as never };
  const target = assertionTarget(statement);
  const label = (property: string) => currentFieldLabel(read, release, property, locale);
  const rank =
    statement.rank === 'preferred'
      ? m.candidate_rank_preferred({}, o)
      : statement.rank === 'deprecated'
        ? m.changes_rank_deprecated({}, o)
        : m.candidate_rank_normal({}, o);
  const hint = number && action && !detailed ? statement.references[0]?.parts[0] : undefined;
  const hintUrl =
    hint?.property.data_type === 'url' && hint.value.type === 'value' ? catalogueWebUrl(hint.value.content) : undefined;
  return (
    <div
      id={inspectionId}
      tabIndex={inspectionId ? -1 : undefined}
      className={
        selected
          ? 'min-w-0 scroll-mt-24 space-y-1 border-s-2 border-primary ps-3 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring'
          : 'min-w-0 space-y-1 wrap-anywhere'
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-24">
          {number && !action && detailed && (
            <p className="text-sm text-muted-foreground">
              {m.graph_explore_statement_number({ number: String(number) }, o)}
            </p>
          )}
          <div className={inspect ? 'text-xl font-semibold' : 'text-base'}>
            <ReadingOverviewContext.Provider value>
              {workQuantity(statement, locale) || value(statement)}
            </ReadingOverviewContext.Provider>
          </div>
        </div>
        {identity}
        {action}
      </div>
      {statement.rank !== 'normal' && (
        <p className="text-sm text-muted-foreground">
          {m.candidate_rank({}, o)}: {rank}
        </p>
      )}
      {!!statement.qualifiers.length && (
        <dl className="space-y-1 text-sm">
          {statement.qualifiers.map((part, index) => {
            const name = label(part.property.id);
            return (
              <div className="flex flex-wrap items-baseline gap-x-2" key={index}>
                <dt className="text-muted-foreground" lang={name.lang}>
                  {name.text}
                </dt>
                <dd className="min-w-0">{value(part)}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {hint && (
        <div className="flex min-w-0 gap-1.5 text-sm text-muted-foreground">
          <BookOpen aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">
            {hintUrl ? <bdi dir="ltr">{hintUrl.href.replace(/^https:\/\//i, '')}</bdi> : value(hint)}
          </span>
        </div>
      )}
      {detailed && (
        <div className="min-w-0 space-y-1 pt-1 text-sm max-sm:[&_[role=definition]]:basis-full">
          {statement.references.length ? (
            <StatementReferenceGroups
              references={statement.references}
              locale={locale}
              label={label}
              value={value}
              showPropertyIds={false}
            />
          ) : (
            <p className="text-muted-foreground">{m.authored_no_citations({}, o)}</p>
          )}
          <NativeDisclosure
            className="space-y-1 text-xs text-muted-foreground"
            label={m.catalogue_technical_details({}, o)}
          >
            {statement.value.type === 'value' &&
              (statement.property.data_type === 'time' || statement.property.data_type === 'quantity') && (
                <ReadingOverviewContext.Provider value={false}>
                  <div>{value(statement)}</div>
                </ReadingOverviewContext.Provider>
              )}
            {statement.rank === 'normal' && (
              <p>
                {m.candidate_rank({}, o)}: {rank}
              </p>
            )}
            <p>
              {m.game_reader_statement({}, o)}{' '}
              <ResourceIdentifier full value={statement.id} label={m.game_reader_statement({}, o)} locale={locale} />
            </p>
            {target && (
              <p>
                {m.specialist_identity_subject_id({}, o)}{' '}
                <ResourceIdentifier
                  full
                  value={target}
                  label={m.specialist_identity_subject_id({}, o)}
                  locale={locale}
                />
              </p>
            )}
            {[
              ...new Set([
                statement.property.id,
                ...statement.qualifiers.map((p) => p.property.id),
                ...statement.references.flatMap((r) => r.parts.map((p) => p.property.id)),
              ]),
            ].map((id) => (
              <p key={id}>
                {label(id).text !== id && <>{label(id).text} · </>}
                <ResourceIdentifier full value={id} label={label(id).text} locale={locale} />
              </p>
            ))}
          </NativeDisclosure>
        </div>
      )}
    </div>
  );
}
