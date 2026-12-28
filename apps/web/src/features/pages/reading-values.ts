import { pickText } from '@rezics/composition';

export const SPOILER_PROPERTY = 'rezics:spoilerLevel';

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

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Check the spelling of a native identifier without imposing a UUID version. */
export function hasUuidShape(value: string): boolean {
  return uuid.test(value);
}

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

// A contributor heading uses the reader's language. Other headings keep the
// language and capitalization of the best available catalogue label.
export function detailFieldLabel(
  property: string,
  label: ReturnType<typeof pageText>,
  locale: string,
  contributors: (locale: string) => string,
) {
  return property === 'schema:contributor'
    ? { text: contributors(locale), lang: undefined }
    : fieldLabel(label, locale);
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
