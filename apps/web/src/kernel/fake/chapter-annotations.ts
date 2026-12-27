import { checkStatementInput } from '@rezics/definitions/validate';
import type { Candidate } from '../../subject/candidates';
import type { RelationStatementInput } from '../../subject/relation-candidates';
import type { FakeRoute } from '../fake-modules';
import { chapterKinds } from '../fixtures/chapter-kinds';
import {
  classicBookDefinitions,
  classicChapterRows,
  classicSubjectRead,
  classicSummary,
  isClassicBookSubject,
} from '../fixtures/classic-books';
import { catalogueContributor } from './catalogue-actions';
import { pageSubjectRead } from './classic-books';
import { storyAccountId } from './identities';

function visit() {
  return { proposals: new Map<string, { holder: string; entry: Candidate }>(), partial: false };
}
let current = visit();
export function prepareChapterProposals({ loseSecondReceipt = true } = {}) {
  const state = visit();
  state.partial = loseSecondReceipt;
  current = state;
  return () => {
    if (current === state) current = visit();
  };
}
const { release, digest } = classicBookDefinitions;

function candidate(statement: Candidate['statement'], selected: boolean): Candidate {
  return {
    id: statement.id,
    source: null,
    retracted: null,
    retraction: null,
    release: digest,
    revision: statement.rezics?.revision ?? 1,
    decision: selected ? 'accepted' : null,
    head: selected ? 1 : null,
    rank: selected ? 'normal' : null,
    statement,
  };
}

const route: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (storyAccountId() !== catalogueContributor || !isClassicBookSubject(id)) return;
  if (!request.headers.has('authorization')) return { status: 401 };
  const state = current;
  if (request.method === 'GET') {
    const query = new URL(request.url).searchParams;
    const property = query.get('property')!;
    const target = query.get('target');
    const matches = (item: Candidate['statement']) => {
      const key = item.qualifiers.find((part) => part.property.id === 'wdt:P642')?.value;
      return (
        item.property.id === property &&
        (!target || (item.value.type === 'value' && item.value.content === target)) &&
        (key?.type === 'value' ? key.content : null) === query.get('key')
      );
    };
    const active =
      property === 'rezics:chapter'
        ? classicChapterRows(id, false)
            .filter(({ chapter }) => chapter.id === target)
            .map(({ row }) => row)
        : property === 'rezics:hostedChapter'
          ? ((await pageSubjectRead(id, 'en')).subject.statements[property] ?? [])
          : (classicSubjectRead(id, 'en').subject.statements[property] ?? []);
    const selected = active.filter(matches).map((row) => candidate(row, true));
    const proposed = Array.from(state.proposals.values()).filter(
      ({ holder, entry }) => holder === id && matches(entry.statement),
    );
    return {
      status: 200,
      candidates: [...proposed.map(({ entry }) => entry), ...selected],
      adoption: selected.length ? { mode: 'replace', head: 1 } : null,
      next: null,
    };
  }
  const key = request.headers.get('idempotency-key');
  if (!key) return { status: 400 };
  const stored = state.proposals.get(key);
  if (stored) return { status: 201, candidate: stored.entry.id, revision: stored.entry.revision };
  const { statement } = (await request.json()) as { statement: RelationStatementInput };
  if (statement.property.id === 'rezics:hostedChapter') {
    const holderType = classicSummary(id).type;
    if (
      !release.types[holderType]?.properties.includes(statement.property.id) ||
      checkStatementInput(statement, release, { holderType }).violations.length
    )
      return { status: 400, code: 'invalid_input' };
  }
  const read = (part: RelationStatementInput['qualifiers'][number]) => ({
    property: { id: part.property.id, data_type: release.properties[part.property.id]!.datatype },
    value: part.value,
  });
  const revision = state.proposals.size + 2;
  const entry = candidate(
    {
      ...read(statement),
      id: crypto.randomUUID(),
      rank: 'normal',
      qualifiers: statement.qualifiers.map(read),
      references: statement.references.map(({ parts }) => ({ hash: 'source', parts: parts.map(read) })),
      rezics: { release: digest, revision },
    },
    false,
  );
  state.proposals.set(key, { holder: id, entry });
  // A lost second acknowledgement retries the original command and receives the stored receipt.
  if (state.partial && revision === 3) return { status: 503, code: 'unavailable' };
  return { status: 201, candidate: entry.id, revision };
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/chapter-kinds',
    story: () => ({ status: 200, items: chapterKinds }),
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (storyAccountId() !== catalogueContributor) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      if (
        !resources?.some((resource) => resource.type === 'semantic.context') ||
        !resources.some((resource) => resource.type === 'semantic.subject' && isClassicBookSubject(resource.id))
      )
        return;
      if (!request.headers.has('authorization')) return { status: 401 };
      return {
        status: 200,
        resources: resources.map((resource) => ({
          ...resource,
          viewerActions:
            resource.type === 'semantic.context'
              ? [{ action: 'statement:propose', operations: ['subject.propose'] }]
              : [{ action: 'subject:read', operations: ['subject.list_candidates'] }],
        })),
      };
    },
  },
  ...['GET', 'POST'].map((method) => ({ method, path: /^\/v1\/subjects\/([^/]+)\/candidates$/, story: route })),
];
