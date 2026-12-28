import type { KernelClient, SubjectRead } from '@rezics/client';
import { candidateContext } from '../pages/visit-host-port';
import type { RecipeRead } from './recipe-editor';
import { defaultReader } from '../../subject/reader';
import { spoilerLevel, type Stmt } from '../pages/shared';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';

export const materialProperty = 'wdt:P186';
export const materialCursorLimit = 32768;
const pageSize = 32;
type Ready = Extract<RecipeRead, { ok: true }>;
type Statements = SubjectRead['subject']['statements'][string];
export type MaterialAddress = Pick<SubjectRead['subject'], 'id' | 'release' | 'revision'> & { cursor?: string };
export type MaterialPage = {
  rows: Statements;
  related: SubjectRead['related'];
  next: string | null;
  caughtUp: boolean;
  skipped?: boolean;
  exact?: number;
};
export type RetiredRecipe = 'changed' | 'concealed';
export type ReadMaterials = (
  address: MaterialAddress,
  signal: AbortSignal,
) => Promise<MaterialPage | RetiredRecipe | 'unavailable'>;

export function materialPreviewComplete(read: Ready, recipe: SubjectRead) {
  const { statements, relationCounts } = recipe.subject;
  return (
    !read.fields.includes(materialProperty) ||
    relationCounts[materialProperty] === (statements[materialProperty]?.length ?? 0)
  );
}

// The forward page carries no holder revision. Read the same public Global recipe on both sides of it.
export async function readRecipeMaterials(
  client: KernelClient,
  locale: string,
  { id, revision, release, cursor }: MaterialAddress,
): ReturnType<ReadMaterials> {
  const endpoint = client.subjects({ id });
  const fetch = { cache: 'no-store', redirect: 'manual' } as const;
  async function checkHolder(): Promise<RetiredRecipe | 'unavailable' | undefined> {
    const reply = await endpoint.get({
      query: { context: candidateContext, includeDocuments: false, includeViewerActions: false },
      fetch,
    });
    if (reply.status === 403 || reply.status === 404 || reply.status === 308) return 'concealed';
    if (reply.status !== 200 || !reply.data) return 'unavailable';
    const { subject } = reply.data;
    if (
      subject.id !== id ||
      subject.revision !== revision ||
      subject.release !== release ||
      subject.context !== candidateContext ||
      subject.type !== 'schema:Recipe'
    )
      return 'changed';
    return;
  }
  try {
    const before = await checkHolder();
    if (before) return before;
    const page = await endpoint.relations.get({
      query: {
        property: materialProperty,
        context: candidateContext,
        language: locale,
        limit: pageSize,
        ...(cursor && { cursor }),
      },
      fetch,
    });
    if (page.status === 403 || page.status === 404 || page.status === 308) return 'concealed';
    if (page.status !== 200 || !page.data) return 'unavailable';
    const { next, relations, freshness, count } = page.data;
    if (
      relations.length > pageSize ||
      typeof freshness.caught_up !== 'boolean' ||
      (next !== null && (typeof next !== 'string' || !next || next === cursor || next.length > materialCursorLimit))
    )
      return 'unavailable';
    const rows: Statements = [];
    const related: SubjectRead['related'] = {};
    for (const { statement, target, summary, related: qualifiers } of relations) {
      if (
        statement.property.id !== materialProperty ||
        (target && (statement.value.type !== 'value' || statement.value.content !== target)) ||
        (summary && (!target || (target !== summary.id && qualifiers?.[target]?.redirect !== summary.id)))
      )
        return 'unavailable';
      if (!visibleIngredient(statement)) continue;
      for (const [key, item] of Object.entries(qualifiers ?? {})) {
        if (item.id === key || item.redirect === item.id)
          related[key] = {
            type: item.type,
            labels: item.label ? { [item.label.language]: item.label.value } : {},
            ...(item.redirect && { redirect: item.redirect }),
          };
      }
      if (target && summary?.id === target)
        related[target] = {
          type: summary.type,
          labels: summary.label ? { [summary.label.language]: summary.label.value } : {},
        };
      rows.push(statement);
    }
    const after = await checkHolder();
    return (
      after ?? {
        rows,
        related,
        next,
        caughtUp: freshness.caught_up,
        skipped: rows.length !== relations.length,
        ...(count?.exact && { exact: count.value }),
      }
    );
  } catch {
    return 'unavailable';
  }
}

export type MaterialSelection = Pick<MaterialPage, 'rows' | 'related'> & { complete: boolean };

// Preserve all earlier editor targets. Only the explicit cooking selection drives shopping, checks and files.
export function withRecipeMaterials(read: Ready, selection: MaterialSelection): Ready {
  const recipe = read.public;
  if (!recipe) return read;
  const ids = new Set(selection.rows.map(({ id }) => id));
  const { subject } = recipe;
  const retained = (subject.statements[materialProperty] ?? []).filter((row) => !ids.has(row.id));
  return {
    ...read,
    materialSelection: selection,
    public: {
      ...recipe,
      related: { ...recipe.related, ...selection.related },
      subject: {
        ...subject,
        statements: { ...subject.statements, [materialProperty]: [...selection.rows, ...retained] },
      },
    },
  };
}

export function visibleIngredient(row: Stmt) {
  return row.rank !== 'deprecated' && spoilerLevel(row) <= defaultReader.spoilerLevel;
}

export type MaterialWindow = {
  page: MaterialPage;
  selection: MaterialSelection;
  independent: boolean;
  clean: boolean;
  expected?: number;
  history?: CursorHistory;
};

export function ingredientWindow(
  recipe: SubjectRead,
  page: MaterialPage,
  prior?: MaterialWindow,
): MaterialWindow | undefined {
  const cursor = prior?.page.next;
  const history = cursor ? rememberCursor(prior?.history, cursor) : undefined;
  if (page.next && seenCursor(history, page.next)) return;
  const visible = page.rows.filter(visibleIngredient);
  const previous = prior?.selection;
  const independent = !!prior?.independent || (previous?.rows.length ?? 0) + visible.length > 512;
  const rows = independent || !previous ? visible : [...previous.rows, ...visible];
  const ids = new Set(rows.map(({ id }) => id));
  if (ids.size !== rows.length) return;
  // A caught-up cursor can still pass withheld rows. A deep page cannot prove the prefix.
  const expected = prior
    ? prior.expected
    : (recipe.subject.relationCounts[materialProperty] ?? (page.next === null ? page.exact : undefined));
  const clean =
    (prior?.clean ?? true) &&
    page.caughtUp &&
    !page.skipped &&
    visible.length === page.rows.length &&
    (page.exact === undefined || page.exact === expected);
  const preview = recipe.subject.statements[materialProperty] ?? [];
  const complete =
    !independent && clean && page.next === null && expected === rows.length && preview.every((row) => ids.has(row.id));
  const related = independent || !previous ? page.related : { ...previous.related, ...page.related };
  return {
    page: { ...page, rows: visible },
    selection: { rows, related, complete },
    independent,
    clean,
    ...(expected !== undefined && { expected }),
    ...(history && { history }),
  };
}
