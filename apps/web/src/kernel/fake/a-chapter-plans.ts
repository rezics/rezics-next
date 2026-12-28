import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { PresentedReadingDestination, ReadingDestination, ReadingChoice } from '@rezics/operations/resource';
import type { FakeRoute } from '../fake-modules';
import { classicChapterHolder, classicSummary, isClassicBookSubject } from '../fixtures/classic-books';
import recorded from '../recorded/library-collection.json';
import { narrativeSubjects, prepareNarrativeShowcase } from './a-narrative-showcase';
import { catalogueSummary } from './catalogue-showcase';
import { storyAccountId } from './identities';

type Entry = { subjectId: string; destination: ReadingDestination };
const id = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bcb';
export const planPath = '/collections/' + id;
const base = '/v1' + planPath;
function destination({ subjectId, destination }: Entry): PresentedReadingDestination {
  const book =
    narrativeSubjects.find((item) => item.id === destination.holderId) ?? classicChapterHolder(destination.holderId);
  const fact = book?.statements['rezics:chapter']?.find((row) => row.id === destination.statement);
  if (!book || !fact || fact.value.type !== 'value' || fact.value.content !== subjectId)
    return { state: 'unavailable' };
  if (destination.language) {
    const language = book.statements['schema:inLanguage']?.find((row) => row.id === destination.languageStatement);
    if (language?.value.type !== 'value' || language.value.content !== destination.language)
      return { state: 'unavailable' };
  }
  if (destination.series) {
    const placement = book.statements['wdt:P179']?.find((row) => row.id === destination.series?.statement);
    if (placement?.value.type !== 'value' || placement.value.content !== destination.series.id)
      return { state: 'unavailable' };
  }
  const number = fact.qualifiers.find((row) => row.property.id === 'schema:position')?.value;
  return {
    ...destination,
    state: 'available',
    holderTitle: book.labels.en ?? null,
    position: number?.type === 'value' ? String(number.content) : null,
  };
}

function rows(entries: Entry[]) {
  return entries.map((entry, i) => {
    const chapter = narrativeSubjects.find((item) => item.id === entry.subjectId);
    const subject = chapter
      ? catalogueSummary(chapter, null)
      : isClassicBookSubject(entry.subjectId)
        ? classicSummary(entry.subjectId)
        : null;
    return {
      id: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7c' + String(i + 1).padStart(2, '0'),
      target: { family: 'subject', id: entry.subjectId },
      subjectId: entry.subjectId,
      subject,
      note: null,
      addedAt: recorded.collection.createdAt,
      destination: destination(entry),
      readingChoice: undefined as ReadingChoice | undefined,
    };
  });
}
function create(title: string, plan: Entry[]) {
  const members = rows(plan);
  return {
    collection: {
      ...recorded.collection,
      id,
      title,
      description: null,
      visibility: 'private',
      membershipKind: 'curated',
      curatorAccountId: storyAccountId(),
      memberCount: members.length,
      reading: { revision: 0, currentMemberId: members[0]?.id ?? null },
    },
    members,
  };
}
let active:
  | { value?: ReturnType<typeof create>; removeOnSave?: boolean; interrupt?: boolean; receipt?: string }
  | undefined;

export function prepareChapterPlans(initial = false) {
  const visit = (active = {} as NonNullable<typeof active>);
  if (initial) {
    const home = narrativeSubjects.find((item) => item.labels.en === 'After the Last Tram')!;
    const chapters = home.statements['rezics:chapter']!;
    visit.value = create(
      'After the Last Tram · First stops',
      [chapters[2]!, chapters[0]!, chapters[1]!].map((row) => ({
        subjectId: row.value.type === 'value' ? String(row.value.content) : '',
        destination: {
          context: PAGE_GLOBAL_CONTEXT,
          holderId: home.id,
          statement: row.id,
          ...(row === chapters[0]
            ? { language: 'ja', languageStatement: home.statements['schema:inLanguage']![0]!.id }
            : {}),
        },
      })),
    );
  }
  return () => {
    if (active === visit) active = undefined;
  };
}

export function prepareSavedPlan(scenario?: 'repeat' | 'removed' | 'interrupted') {
  const release = prepareNarrativeShowcase();
  const finish = prepareChapterPlans(true);
  if (scenario && active?.value) {
    const { members, collection } = active.value;
    const repeat = members[1]!;
    const again = (index: number) => ({ ...repeat, id: repeat.id.slice(0, -1) + index });
    members.push(
      again(4),
      { ...again(5), readingChoice: 'done' },
      { ...again(6), readingChoice: 'skip' },
      { ...again(7), destination: { state: 'unavailable' } },
    );
    collection.memberCount = members.length;
    active.removeOnSave = scenario === 'removed';
    active.interrupt = scenario === 'interrupted';
  }
  return () => {
    finish();
    release();
  };
}
const denied = { status: 404, code: 'not_found' };
export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/collections/plan-preview',
    story: async ({ request }) => {
      if (!active || !request.headers.has('authorization')) return;
      const { plan } = (await request.json()) as { plan: Entry[] };
      return {
        status: 200,
        members: plan.map((entry) => ({ subjectId: entry.subjectId, destination: destination(entry) })),
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/collections',
    story: async ({ request }) => {
      if (!active || !request.headers.has('authorization')) return;
      const { plan, title } = (await request.json()) as { plan?: Entry[]; title: string };
      if (!plan) return;
      if (plan.some((entry) => destination(entry).state !== 'available')) return { status: 409, code: 'conflict' };
      active.value = create(title, plan);
      return { status: 201, collection: active.value.collection };
    },
  },
  {
    method: 'GET',
    path: base,
    story: ({ request }) =>
      active?.value &&
      (request.headers.has('authorization') ? { status: 200, collection: active.value.collection } : denied),
  },
  {
    method: 'GET',
    path: base + '/members',
    story: ({ request }) =>
      active?.value &&
      (request.headers.has('authorization') ? { status: 200, members: active.value.members, next: null } : denied),
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!active?.value || !request.headers.has('authorization')) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      if (resources.length !== 1 || resources[0]?.id !== id) return;
      return {
        status: 200,
        resources: [
          {
            type: 'library.collection',
            id,
            viewerActions: [
              { action: 'collection:update', operations: ['collection.update', 'collection_member.update'] },
            ],
          },
        ],
      };
    },
  },
  {
    method: 'PATCH',
    path: new RegExp('^' + base + '/members/([^/]+)$'),
    story: async ({ request, match }) => {
      if (!active?.value || !request.headers.has('authorization')) return;
      const { collection, members } = active.value;
      const { reading } = collection;
      const member = members.find((row) => row.id === match?.[1]);
      const {
        readingRevision,
        choice,
        continueAtMemberId,
        destination: replacement,
      } = (await request.json()) as {
        readingRevision: number;
        continueAtMemberId?: string;
        choice: ReadingChoice | 'clear' | 'current';
        destination?: ReadingDestination;
      };
      const target = members.find((row) => row.id === continueAtMemberId);
      const receipt = JSON.stringify([
        request.headers.get('idempotency-key'),
        request.headers.get('if-match'),
        member?.id,
        choice,
        readingRevision,
        continueAtMemberId,
      ]);
      if (target && active.receipt === receipt) return { status: 200, member, reading };
      if (target && active.removeOnSave) {
        active.removeOnSave = false;
        members.splice(members.indexOf(target), 1);
        collection.memberCount--;
        collection.revision++;
        return { status: 409, code: 'conflict' };
      }
      if (member && replacement && request.headers.get('if-match') === '"' + collection.revision + '"') {
        const shown = destination({ subjectId: member.subjectId, destination: replacement });
        if (shown.state !== 'available') return { status: 404, code: 'not_found' };
        collection.revision++;
        member.destination = shown;
        return { status: 200, member };
      }
      if (
        !member ||
        (continueAtMemberId !== undefined &&
          (!target ||
            target === member ||
            target.readingChoice ||
            reading.currentMemberId !== member.id ||
            choice !== 'done' ||
            member.destination.state !== 'available' ||
            target.destination.state !== 'available')) ||
        readingRevision !== reading.revision ||
        request.headers.get('if-match') !== '"' + collection.revision + '"'
      )
        return { status: 409, code: 'conflict' };
      reading.revision++;
      if (target) reading.currentMemberId = target.id;
      else if (choice === 'current') reading.currentMemberId = member.id;
      else if (reading.currentMemberId === member.id) reading.currentMemberId = null;
      member.readingChoice = choice === 'done' || choice === 'skip' ? choice : undefined;
      if (target && active.interrupt) {
        active.interrupt = false;
        active.receipt = receipt;
        return { status: 503, code: 'unavailable' };
      }
      return { status: 200, member, reading };
    },
  },
];
