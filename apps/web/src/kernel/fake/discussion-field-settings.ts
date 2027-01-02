import type { DiscussionFieldsInput } from '@rezics/client';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import search from '../recorded/search.json';
import { clubAccessDenied, interfaceRealmId } from './realm-home-interface';
import { realmSettingsOwnerId } from './realm-home-interface-settings';

const id = (number: number) => '01a1a800-0000-7000-8000-' + String(2000 + number).padStart(12, '0');
const editions = [1, 2].map((n) => ({ id: id(n), type: 'bf:Instance', name: 'The Little Prince · bilingual edition' }));
const subjects = [...editions, ...search.subjects.map(({ id, type, labels }) => ({ id, type, name: labels.en }))];
const base: DiscussionFieldsInput['fields'] = [
  {
    id: id(3),
    name: 'Section',
    source: 'assignment',
    required: true,
    maximum: 1,
    options: [
      {
        id: id(4),
        label: 'Reading notes',
        description: 'Share a passage or question about this book.',
        managerOnly: false,
      },
      {
        id: id(5),
        label: 'Translation notes',
        description: 'Compare wording in two translations.',
        managerOnly: false,
        parentId: id(4),
      },
      { id: id(6), label: 'Announcements', managerOnly: true },
    ],
  },
  {
    id: id(7),
    name: 'Reading group',
    source: 'assignment',
    required: false,
    maximum: 2,
    options: [
      { id: id(8), label: 'First read', managerOnly: false },
      { id: id(9), label: 'Bilingual workshop', managerOnly: false, restrictedWith: [id(5)] },
    ],
  },
  {
    id: id(10),
    name: 'Verified edition',
    source: 'approval',
    required: false,
    maximum: 1,
    options: editions.map((item, index) => ({
      id: id(11 + index),
      managerOnly: true,
      subjectId: item.id,
      description: index === 0 ? 'French and English on facing pages.' : 'Full English text first.',
    })),
  },
];

type Scenario =
  | 'current'
  | 'status'
  | 'dependent'
  | 'missing'
  | 'conflict'
  | 'lost'
  | 'withdrawn'
  | 'unconfirmed'
  | 'full'
  | 'empty';
type Visit = DiscussionFieldsInput & { scenario: Scenario; receipt?: string };
let visit: Visit | undefined;

export function prepareDiscussionFields(scenario: Scenario) {
  const fields = scenario === 'empty' ? [] : structuredClone(base);
  if (scenario === 'status')
    fields.push({
      id: id(14),
      name: 'Resolution',
      source: 'assignment',
      status: true,
      required: false,
      maximum: 1,
      options: [
        { id: id(15), label: 'Open', managerOnly: true },
        { id: id(16), label: 'Under review', managerOnly: true },
        { id: id(17), label: 'Fixed', managerOnly: true },
      ],
    });
  if (scenario === 'dependent') {
    const section = fields[0]!;
    section.options[0] = { id: id(4), subjectId: editions[0]!.id, managerOnly: false };
    section.options.push({ id: id(13), label: 'Editorial updates', parentId: id(6), managerOnly: false });
  }
  if (scenario === 'missing') {
    fields[2]!.options.push({ id: id(13), managerOnly: true });
    fields[2]!.options[0]!.parentId = id(13);
  }
  if (scenario === 'full')
    fields.push({
      id: id(14),
      name: 'Chapter',
      source: 'assignment',
      required: false,
      maximum: 3,
      options: Array.from({ length: 57 }, (_, n) => ({
        id: id(15 + n),
        label: 'Chapter ' + (n + 1),
        managerOnly: false,
      })),
    });
  const active: Visit = { fields, scenario, policyRevision: 3 };
  visit = active;
  return () => {
    if (visit === active) visit = undefined;
  };
}

function owner(request: Request) {
  return (
    request.headers.has('authorization') &&
    storyAccountId() === realmSettingsOwnerId &&
    fakeAdmitted.includes(request.method === 'GET' ? 'realm.discussion_classifications' : 'realm.discussion_fields_set')
  );
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/discussionClassifications`,
    story: ({ request }) => {
      if (!visit || new URL(request.url).searchParams.get('fieldsOnly') !== 'yes') return;
      if (clubAccessDenied(request)) return { status: 404 };
      if (!owner(request)) return { status: 403 };
      return {
        status: 200,
        realmId: interfaceRealmId,
        canManage: true,
        supportsAnswerStatus: false,
        coverage: 'current',
        policyRevision: visit.policyRevision,
        fields: visit.fields,
        subjects: subjects.filter((subject) =>
          visit!.fields.some((field) => field.options.some((value) => value.subjectId === subject.id)),
        ),
        thread: null,
        discussions: [],
        nextCursor: null,
      };
    },
  },
  {
    method: 'PUT',
    path: `/v1/realms/${interfaceRealmId}/discussionFields`,
    story: async ({ request }) => {
      const active = visit;
      if (!active) return;
      if (clubAccessDenied(request)) return { status: 404 };
      if (!owner(request)) return { status: 403 };
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400 };
      const body = (await request.json()) as DiscussionFieldsInput;
      const receipt = JSON.stringify([key, body]);
      const retry = receipt === active.receipt;
      if (active.scenario === 'withdrawn' || (active.scenario === 'unconfirmed' && retry)) {
        active.scenario = 'current';
        if (retry) {
          active.fields = body.fields;
          active.policyRevision++;
        }
        const verified = active.fields.find((field) => field.id === id(10));
        const edition = verified?.options.find((value) => value.id === id(11));
        if (edition) {
          delete edition.subjectId;
          delete edition.description;
        }
        return { status: 404 };
      }
      if (retry) return { status: 200, revision: active.policyRevision };
      if (active.scenario === 'conflict') {
        active.scenario = 'current';
        active.fields[0]!.name = 'Reading section';
        active.policyRevision++;
      }
      if (body.policyRevision !== active.policyRevision) return { status: 409 };
      if (
        body.fields.some((field) =>
          field.options.some((value) => value.subjectId && !subjects.some((item) => item.id === value.subjectId)),
        )
      )
        return { status: 422 };
      active.receipt = receipt;
      if (active.scenario === 'unconfirmed') return { status: 503 };
      active.fields = body.fields;
      active.policyRevision++;
      if (active.scenario === 'lost') {
        const added = active.fields.flatMap((field) => field.options).find((option) => option.label === 'Book club');
        if (added) added.id = id(30);
        active.scenario = 'current';
        return { status: 503 };
      }
      return { status: 200, revision: active.policyRevision };
    },
  },
];
