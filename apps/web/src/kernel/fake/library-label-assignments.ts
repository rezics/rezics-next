import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { unprofiledSubjectRead } from './library-unprofiled-subject';
import prince from '../recorded/subject.json';
import princePage from '../recorded/subject-page.json';
import { activeLabelStoryLabels, isLabelCatalogueStory } from './library-labels';
import { labelReadStoryFailure } from './library-labels';
import { normalizeLibraryLabelName } from '../../library/subject-label-name';
import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import { classicBook, classicSummary, classicFixtureId } from '../fixtures/classic-books';
import { recordedBookState } from './library-entry-states.ts';

const labelIds = Array.from(
  { length: 32 },
  (_, index) => `0192f3a0-6c1e-7b2a-9d4e-${String(801 + index).padStart(12, '0')}`,
);
const storyNames = ['Reading list', 'Favorites', 'Read later'];
let subjectCount = 3;
let shelfCount = 3;
type ShelfStoryMode = 'editions' | 'prefix' | 'classic' | 'default' | 'reading' | 'sparse' | 'subject' | 'unprofiled';
let shelfStoryMode: ShelfStoryMode = 'default';
let nextShelfStoryMode: ShelfStoryMode = 'default';
type Failure = 'assign' | 'unassign';
let nextFailure: Failure | undefined;
let failure: Failure | undefined;
let removalReply: Promise<void> | undefined;

/** Let the reader leave and reopen the private step before the simulated reply arrives. */
export function holdLabelRemovalReply() {
  const pending = Promise.withResolvers<void>();
  removalReply = pending.promise;
  return () => pending.resolve();
}

let wishId: string | undefined;
const createdLabels = new Map<string, { id: string; name: string; revision: number }>();
type Assignment = { id: string; labelId: string; subjectId: string; revision: number };
const addedAssignments = new Map<string, Assignment>();
const removedAssignments = new Set<string>();
let assetSubjects: readonly NonNullable<SubjectRead['summary']>[] | undefined;

export function assetLabelVisits(subjects: readonly NonNullable<SubjectRead['summary']>[]) {
  assetSubjects = subjects;
  return () => {
    if (assetSubjects === subjects) assetSubjects = undefined;
  };
}
export function hasSavedAssetLabel(id: string) {
  return !!assetSubjects && subjectAssignments(id).length > 0;
}

export function resetLabelAssignmentStory(): void {
  shelfStoryMode = nextShelfStoryMode;
  nextShelfStoryMode = 'default';
  removalReply = undefined;
  failure = nextFailure;
  wishId = undefined;
  nextFailure = undefined;
  removedAssignments.clear();
  addedAssignments.clear();
  createdLabels.clear();
}

/** Story pages opt into exact populations without changing the fixture or the current fake site behavior. */
export function setLibraryLabelStorySizes(input: {
  subject?: number;
  shelf?: number;
  scenario?: ShelfStoryMode;
  failOnce?: Failure | undefined;
}): void {
  nextShelfStoryMode = input.scenario ?? 'default';
  nextFailure = input.failOnce;
  if (input.subject !== undefined) {
    const next = Math.max(0, Math.min(32, Math.floor(input.subject)));
    if (next !== subjectCount) {
      removedAssignments.clear();
      addedAssignments.clear();
      createdLabels.clear();
      subjectCount = next;
    }
  }
  if (input.shelf !== undefined) shelfCount = Math.max(0, Math.min(320, Math.floor(input.shelf)));
}

function labels() {
  return [
    ...labelIds.map((id, index) => ({
      id,
      name:
        shelfStoryMode === 'prefix'
          ? index === 0
            ? 'Café 读'
            : 'Café 读 ' + String(index).padStart(2, '0')
          : index === labelIds.length - 1
            ? 'Empty label'
            : (storyNames[index] ?? `Story label ${index + 1}`),
      revision: 1,
    })),
    ...createdLabels.values(),
    ...activeLabelStoryLabels(),
  ];
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = await request
    .clone()
    .json()
    .catch(() => undefined);
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function subjectAssignments(targetSubjectId: string) {
  const initial = Array.from(
    { length: assetSubjects || (shelfStoryMode === 'editions' && targetSubjectId.endsWith('6002')) ? 0 : subjectCount },
    (_, index) => ({
      id: `0192f3a0-6c1e-7b2a-9d4e-${String(1000 + index).padStart(12, '0')}`,
      labelId: labelIds[index]!,
      subjectId: targetSubjectId,
      revision: 1,
    }),
  );
  // An undo of a seeded assignment replaces the old revision under the same identity.
  return [...initial.filter((row) => !addedAssignments.has(row.id)), ...addedAssignments.values()]
    .filter((row) => row.subjectId === targetSubjectId && !removedAssignments.has(row.id))
    .sort((left, right) => left.labelId.localeCompare(right.labelId));
}

const readingTitles = ['The Left Hand of Darkness', 'A Wizard of Earthsea', '', 'Piranesi', 'The Dispossessed'];

export function labelStoryBookSummary(request: Request) {
  const locale = request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
  const title = pickText(prince.subject.labels, locale);
  return { ...prince.summary, label: { language: title.lang ?? 'en', value: title.text } };
}

function labelShelf(labelIdValue: string, request: Request): KernelRecording | undefined {
  const label = labels().find((item) => item.id === labelIdValue);
  const empty = labelIds[31] === labelIdValue;
  if (!label && !empty) return { status: 404, code: 'not_found' };
  if (label && assetSubjects) {
    const assignments = assetSubjects.flatMap((subject) =>
      subjectAssignments(subject.id)
        .filter((assignment) => assignment.labelId === label.id)
        .map((assignment) => ({ ...assignment, subject, libraryEntry: null })),
    );
    return { status: 200, assignments, label, next: null };
  }
  const mode = shelfStoryMode;
  // A visit that starts on a Subject has one real work. Its shelf reads the same assignments as the picker.
  if (label && (mode === 'subject' || mode === 'unprofiled')) {
    const subject = mode === 'unprofiled' ? unprofiledSubjectRead(request).summary! : labelStoryBookSummary(request);
    const assignments = subjectAssignments(subject.id)
      .filter((row) => row.labelId === label.id)
      .map((row) => ({
        ...row,
        subject,
        libraryEntry:
          mode === 'unprofiled'
            ? null
            : {
                subjectId: subject.id,
                revision: 15,
                incarnationId: '0192f3a0-6c1e-7b2a-9d4e-000000000099',
                state: recordedBookState(2),
                activeProgressSession: null,
              },
      }));
    return { status: 200, assignments, label, next: null };
  }
  const size = empty ? 0 : shelfCount;
  const url = new URL(request.url);
  const cursor = url.searchParams.get('cursor');
  const offset = cursor === null ? 0 : Number(/^label-shelf:(\d+)$/.exec(cursor)?.[1]);
  if (!Number.isSafeInteger(offset) || offset < 0 || (cursor && offset >= size))
    return { status: 400, code: 'invalid_cursor' };
  // A sparse native page still owns its continuation. The next page is a replacement, not a local append.
  const sparse = mode === 'sparse';
  const pageSize = sparse ? (offset === 0 ? 1 : 2) : Math.min(Math.max(0, size - offset), 100);
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') ?? 100)));
  const novel = mode === 'classic' ? classicBook('dream-of-the-red-chamber') : undefined;
  const works = novel ? [classicSummary(novel.id), prince.summary] : [];
  const rows = Array.from({ length: Math.min(pageSize, limit) }, (_, pageIndex) => {
    const index = offset + pageIndex;
    const classic = works[index];
    const rowSubjectId = classic?.id ?? `0192f3a0-6c1e-7b2a-9d4e-${String(1100 + index).padStart(12, '0')}`;
    const tombstone = index === 2;
    return {
      id: `0192f3a0-6c1e-7b2a-9d4e-${String(1200 + index).padStart(12, '0')}`,
      labelId: labelIdValue,
      subjectId: rowSubjectId,
      revision: 1,
      ...(novel && classic?.id === novel.id
        ? {
            facts: {
              'schema:author': [{ kind: 'item', id: novel.author.id, labels: novel.author.label }],
              'schema:datePublished': [{ kind: 'time', year: novel.year }],
            },
          }
        : {}),
      subject:
        classic ??
        (tombstone
          ? null
          : {
              id: rowSubjectId,
              type: 'schema:Book',
              types: ['schema:Book', 'schema:CreativeWork'],
              label: {
                value:
                  mode !== 'default'
                    ? readingTitles[index % readingTitles.length] || 'Stories of Your Life and Others'
                    : size > 100
                      ? `${['Railway Journal', 'Garden Quarterly', 'Kitchen Almanac'][index % 3]} · ${Math.floor(index / 3) + 1}`
                      : `Label shelf work ${index + 1}`,
                language: 'en',
              },
              cover: null,
            }),
      libraryEntry:
        index === 0
          ? {
              subjectId: rowSubjectId,
              revision: classic ? 1 : 3,
              incarnationId: classic ? classicFixtureId(classic.id, 970) : '0192f3a0-6c1e-7b2a-9d4e-000000001700',
              state: recordedBookState(1),
              activeProgressSession: {
                mode: 'scalar_amount',
                amount: '42',
                total: null,
                unit: 'percent',
                dimension: 'percent',
                locator: null,
                position: null,
                completedUnitCount: 0,
              },
            }
          : index === 1
            ? {
                subjectId: rowSubjectId,
                revision: 1,
                incarnationId: '0192f3a0-6c1e-7b2a-9d4e-000000001701',
                state: recordedBookState(2),
                activeProgressSession: null,
              }
            : null,
    };
  }).filter((row) => !removedAssignments.has(row.id));
  const labelSummary = label ?? { id: labelIdValue, name: 'Empty label', revision: 1 };
  return {
    status: 200,
    assignments: rows,
    label: labelSummary,
    next: sparse
      ? offset === 0
        ? 'label-shelf:20'
        : null
      : size > offset + limit
        ? `label-shelf:${offset + limit}`
        : null,
  };
}

async function answer({ request }: { request: Request }): Promise<KernelRecording | undefined> {
  const url = new URL(request.url);
  if (isLabelCatalogueStory() && /^\/v1\/libraryLabels(?:\/[^/:]+(?::restore)?)?$/.test(url.pathname)) return undefined;
  if (
    request.method === 'GET' &&
    (url.pathname === '/v1/libraryLabelAssignments' || url.pathname === '/v1/libraryLabels')
  ) {
    const failure = labelReadStoryFailure();
    if (failure) return failure;
  }
  if (request.method === 'GET' && url.pathname === '/v1/libraryLabels') {
    if (url.searchParams.get('purpose') === 'wishlist')
      return { status: 200, labels: labels().filter(({ id }) => id === wishId), next: null };
    const query = url.searchParams.get('q') ?? '';
    const prefix = normalizeLibraryLabelName(query);
    if (prefix !== query) {
      url.searchParams.set('q', prefix);
      return answer({ request: new Request(url, request) });
    }
    const matches = labels()
      .filter((label) => label.name.startsWith(query))
      .slice(0, 20);
    const matching = labels().filter((label) => label.name.startsWith(query));
    if (url.searchParams.has('cursor')) return { status: 200, labels: matching.slice(20, 40), next: null };
    if (matching.length > 20) return { status: 200, labels: matches, next: 'label-prefix-next' };
    return { status: 200, labels: matches, next: null };
  }
  if (request.method === 'POST' && url.pathname === '/v1/libraryLabels') {
    const input = await body(request);
    const label = {
      id: `0192f3a0-6c1e-7b2a-9d4e-${String(899 + createdLabels.size).padStart(12, '0')}`,
      name: String(input.name ?? ''),
      revision: 1,
    };
    if (input.purpose === 'wishlist') {
      if (wishId || labels().some((row) => row.name === label.name)) return { status: 409, code: 'conflict' };
      wishId = label.id;
    }
    createdLabels.set(label.id, label);
    return {
      status: 201,
      label: { id: label.id, revision: label.revision },
    };
  }
  if (request.method === 'GET' && url.pathname === '/v1/libraryLabelAssignments') {
    const labelIdValue = url.searchParams.get('labelId');
    if (labelIdValue) return labelShelf(labelIdValue, request);
    const targetSubjectId = url.searchParams.get('subjectId');
    if (!targetSubjectId) return;
    const catalogue = labels();
    const assignments = subjectAssignments(targetSubjectId).map((row) => ({
      ...row,
      label: { name: catalogue.find((label) => label.id === row.labelId)?.name ?? '' },
    }));
    return { status: 200, assignments, next: null };
  }
  const action = /^\/v1\/libraryLabels\/([^/]+):(assign|unassign|restoreAssignment)$/.exec(url.pathname);
  if (request.method === 'POST' && action?.[1]) {
    const id = decodeURIComponent(action[1]);
    const input = await body(request);
    if (typeof input.subjectId !== 'string' || !input.subjectId) return;
    const assignmentId = String(input.assignmentId ?? '0192f3a0-6c1e-7b2a-9d4e-000000000999');
    const targetSubjectId = input.subjectId;
    const current = subjectAssignments(targetSubjectId);
    if (action[2] === 'unassign') {
      if (failure === 'unassign') {
        failure = undefined;
        await removalReply;
        return { status: 503, code: 'unavailable' };
      }
      removedAssignments.add(assignmentId);
      return {
        status: 200,
        deleted: true,
        headers: { 'Library-Label-Assignment-Revision': String(Number(input.revision) + 1) },
      };
    }
    if (action[2] === 'restoreAssignment') removedAssignments.delete(assignmentId);
    const existing = current.find((row) => row.labelId === id && row.subjectId === input.subjectId);
    if (action[2] === 'assign' && labels().find((item) => item.id === id)?.revision !== input.expectedLabelRevision)
      return { status: 409, code: 'conflict' };
    if (action[2] === 'assign' && !existing && current.length >= 32)
      return { status: 409, code: 'library_label_capacity' };
    const assignment =
      action[2] === 'restoreAssignment'
        ? { id: assignmentId, labelId: id, subjectId: targetSubjectId, revision: Number(input.revision) + 1 }
        : (existing ?? {
            id: `0192f3a0-6c1e-7b2a-9d4e-${String(1500 + addedAssignments.size).padStart(12, '0')}`,
            labelId: id,
            subjectId: targetSubjectId,
            revision: 1,
          });
    if (!current.some((row) => row.id === assignment.id)) addedAssignments.set(assignment.id, assignment);
    // Lose the reply after applying the assignment. A retry must recover this same relationship.
    if (action[2] === 'assign' && failure === 'assign') {
      failure = undefined;
      return { status: 503, code: 'unavailable' };
    }
    return { status: 200, assignment: { id: assignment.id, revision: assignment.revision } };
  }
  return undefined;
}

/** A visit from the private picker and its member shelf share the same recorded work and artwork. */
export function isLabelStoryBook(id: string) {
  return shelfStoryMode === 'subject' && id === prince.subject.id;
}

export function labelStoryBookRead(id: string) {
  if (!isLabelStoryBook(id)) return;
  const { body } = princePage.reads.r0;
  return { ...body, summary: { ...body.summary, cover: prince.summary.cover } };
}

export const routes: FakeRoute[] = [
  { method: 'GET', path: '/v1/libraryLabels', story: answer, fixture: answer },
  { method: 'POST', path: '/v1/libraryLabels', story: answer, fixture: answer },
  { method: 'GET', path: '/v1/libraryLabelAssignments', story: answer, fixture: answer },
  {
    method: 'POST',
    path: /^\/v1\/libraryLabels\/[^/]+:(?:assign|unassign|restoreAssignment)$/,
    story: answer,
    fixture: answer,
  },
];
