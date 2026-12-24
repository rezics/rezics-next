import { checkDocument, subjectDefinition, subjectExtension } from '@rezics/document';
import { REVIEW_TAG_LIMIT } from '@rezics/composition';
import { routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import type { SummaryReaderDependencies } from '../semantic/summaries.ts';
import { InvalidDocumentError } from './document.ts';

/** Same identity rule as Realm discussion tags. Redirects must be explicitly reselected. */
export async function readReviewConcepts(deps: SummaryReaderDependencies, ids: string[]) {
  const current = await readCurrentSubjectSummaries(deps, ids);
  return {
    name(id: string) {
      const concept = current.summaries.get(id);
      if (concept?.id !== id || concept.type !== 'skos:Concept') return;
      return concept.label?.value.trim().slice(0, 512) || undefined;
    },
    verify: current.verify,
  };
}

export async function requireReviewTags(deps: SummaryReaderDependencies, ids: string[] | undefined) {
  if (ids === undefined) return;
  if (
    !Array.isArray(ids) ||
    ids.length > REVIEW_TAG_LIMIT ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => typeof id !== 'string' || routeOf(id) === null)
  )
    throw new InvalidDocumentError('Invalid review tags');
  if (!ids.length) return;
  const concepts = await readReviewConcepts(deps, ids);
  if (ids.some((id) => !concepts.name(id))) throw new InvalidDocumentError('Review tag unavailable');
  await concepts.verify();
}

/** The service owns this rule. Only a native inline preview can nominate an exact Concept.
 * Run before taking the Content checkout. Ordinary document validation still owns rejection. */
export async function automaticReviewTags(deps: SummaryReaderDependencies, body: unknown, target?: string | null) {
  if (!checkDocument(body) || body.profile !== 'blocks') return [];
  const candidates = new Set<string>();
  const pending = [body.doc];
  while (pending.length && candidates.size < REVIEW_TAG_LIMIT) {
    const node = pending.pop()!;
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) continue;
    if (node.type === 'extensionInline' && node.attrs?.definition === subjectDefinition) {
      const preview = subjectExtension(node);
      if (
        preview &&
        'subjectId' in preview &&
        preview.subjectId &&
        preview.subjectId !== target &&
        routeOf(preview.subjectId) !== null
      )
        candidates.add(preview.subjectId);
    }
    const children = node.content ?? [];
    for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]!);
  }
  if (!candidates.size) return [];
  const ids = [...candidates];
  const concepts = await readReviewConcepts({ ...deps, actor: { kind: 'anonymous' } }, ids);
  const admitted = ids.filter((id) => concepts.name(id));
  await concepts.verify();
  return admitted;
}

/** Keep concealed author selections intact on an ordinary save. Never send hidden IDs or placeholders. */
export async function disclosedReviewSelection(
  deps: SummaryReaderDependencies,
  selection: { author: string[]; automatic: string[] },
) {
  const ids = [...new Set([...selection.author, ...selection.automatic])];
  if (!ids.length) return { author: [], automatic: [] };
  const concepts = await readReviewConcepts(deps, ids);
  const labels = (keys: string[]) =>
    keys.flatMap((id) => {
      const name = concepts.name(id);
      return name ? [{ id, name }] : [];
    });
  const author = labels(selection.author);
  const automatic = labels(selection.automatic);
  await concepts.verify();
  if (author.length !== selection.author.length) return;
  return { author, automatic };
}
