import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { useState, type ComponentType, type ReactNode } from 'react';
import type { Related, Subject, Summary } from '../../subject/read-contract';
import { SPOILER_PROPERTY } from './values';

export type { Related, Subject, Summary };

export type LinkProps = {
  target?: '_blank';
  rel?: string;
  href: string;
  lang?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
};
export type PageLink = ComponentType<LinkProps>;

export type Snak = {
  property: { id: string; data_type: string };
  value: { type: string; content?: unknown };
};
// The kernel client infers statements as one large union; only these fields are read.
export type Stmt = Snak & {
  id: string;
  rank: string;
  qualifiers: Snak[];
  references: { parts: Snak[] }[];
};

export type Sources = {
  credit: NonNullable<Summary['cover']>['credit'] | null;
  records: unknown[];
};

export type OverviewSources = Sources & {
  selection?: {
    id: string;
    revision: Subject['revision'];
    related: Related;
    fields: import('../catalogue/source-fields').SourceField[];
    detailSources?: import('./detail-sources').DetailSources | undefined;
    labelFor: (property: string) => ReturnType<typeof pageText>;
  };
};

export const linkClass = 'underline-offset-4';
export const linkColor = 'text-primary';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Localized props and read text share the composition fallback chain; `original` is the subject's first language. */
export function pageText(value: unknown, locale: string, original?: string) {
  const safe = typeof value === 'string' || isRecord(value) ? value : '';
  const picked = pickText(safe as string | Record<string, string>, locale, original);
  return {
    text: typeof picked.text === 'string' ? picked.text : '',
    lang: picked.lang && picked.lang !== locale ? picked.lang : undefined,
  };
}

/** A property label used as a field or section name, capitalized in the label's language. */
export function fieldLabel<T extends { text: string; lang?: string | undefined }>(label: T, locale: string): T {
  if (!label.text) return label;
  const [first, ...rest] = Array.from(label.text);
  return { ...label, text: `${first!.toLocaleUpperCase(label.lang ?? locale)}${rest.join('')}` };
}

/** Forward the anchor events and ref supplied by composed controls such as a resource preview. */
export function PlainLink(props: LinkProps) {
  return <a {...props} />;
}

/** Only absolute web URLs become external links, including in references. */
export function webUrl(value: string): boolean {
  return !!catalogueWebUrl(value);
}

export function ExternalValue({ value }: { value: string }) {
  return webUrl(value) ? (
    <a className={`${linkClass} ${linkColor} break-all`} href={value}>
      {value}
    </a>
  ) : (
    <span>{value}</span>
  );
}

/** The spoiler level a statement is qualified with: 0 when it has none, 2 for a level that cannot be read. */
export function spoilerLevel(statement: Stmt): number {
  let level = 0;
  for (const qualifier of statement.qualifiers) {
    if (qualifier.property.id !== SPOILER_PROPERTY) continue;
    const content = qualifier.value.type === 'value' ? qualifier.value.content : undefined;
    const amount = isRecord(content) ? Number(content.amount) : Number.NaN;
    level = Math.max(level, Number.isInteger(amount) ? Math.min(2, Math.max(0, amount)) : 2);
  }
  return level;
}

/** The statements that count: the preferred ones when there are any, else the normal ones. */
export function bestRank(statements: Stmt[]): Stmt[] {
  const preferred = statements.filter((statement) => statement.rank === 'preferred');
  return preferred.length ? preferred : statements.filter((statement) => statement.rank === 'normal');
}

/** Keep the native fact/inspection owners mounted inside a secondary, keyboard-accessible disclosure. */
export function ProfileDetails({
  children,
  locale,
  reveal,
  onOpenChange,
}: {
  children: ReactNode;
  locale: string;
  reveal?: string | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(!!reveal);
  const [lastReveal, setLastReveal] = useState(reveal);
  // Commit the open attribute before a returning native inspection restores keyboard focus.
  if (lastReveal !== reveal) {
    setLastReveal(reveal);
    if (reveal) setExpanded(true);
  }
  return (
    <details
      open={expanded}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        onOpenChange?.(event.currentTarget.open);
      }}
      data-slot="people-profile-details"
      className="group/profile min-w-0 border-t border-border pt-2"
    >
      <DisclosureSummary className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium no-underline after:size-1.5 after:-rotate-45 after:border-e after:border-b group-open/profile:after:rotate-45 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {m.subject_details({}, { locale: locale as never })}
      </DisclosureSummary>
      <div className="min-w-0 space-y-6 pt-4 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
