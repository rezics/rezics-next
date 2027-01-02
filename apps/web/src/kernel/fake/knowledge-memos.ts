import {
  documentChecklist,
  documentText,
  fromMarkdownWithTasks,
  fromPlainText,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  withDocumentIds,
  type DocumentSnapshot,
} from '@rezics/document';
import { compareTagKeys, matchesChecklist, memoCapturedAt, memoInstant, type MemoCapture } from '../../knowledge/memo';
import { hostedBookHref } from '../../books/reader/address';
import { browserPublicOrigin } from '../../shell/origin';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';
import { MemoTopics } from './knowledge-memo-topics';
import { memoViewSet, type MemoViews } from '../../knowledge/memo-views-data';
import { MemoRelations, relationChange } from './knowledge-memo-relations';
import { isRecord } from './languages';

const path = new RegExp(
  '^/v1/accounts/' + knowledgeCreateAccount + '/knowledge/memos(?::search|/([0-9a-f-]+)(/history|:trash|:restore)?)?$',
);
const headers = { 'cache-control': 'private, no-store' };
const unavailable = { status: 503, code: 'service_unavailable', headers };
const missing = { status: 404, code: 'not_found', headers };
const invalid = { status: 400, code: 'invalid_request', headers };
const stale = { status: 412, code: 'precondition_failed', headers };
const examples = [
  'Why does the pilot draw a box instead of a sheep?',
  'Look up the first French edition and compare the illustrations.',
  'The rose asks for a glass globe but is proud of her thorns. Read that scene again.',
  'A railway switchman who never takes the train.',
  'What changes if the traveller tells this story years later?',
  'Try ending the essay with the empty landscape.',
  'Check the dedication to Léon Werth.',
  'Two sunsets on the same day',
  'Find the passage about the sound of wheat.',
  'The lamplighter has no time left to sleep.',
  'Draw a map of the planets in order of the visit.',
  'Which colours disappear in the later edition?',
  'The geographer never leaves his desk.',
  'Compare the two drawings of the elephant.',
  'Reread the conversation in the garden.',
  'Could the well have existed before the walk?',
  'Write about the silence after the question.',
  'First impressions from the translation group',
  'Put the night train before the desert scene.',
  'A second reading of the opening paragraph',
  'Return the borrowed copy to the library.',
];
type Revision = { revisionId: string; savedAt: string; body: DocumentSnapshot; subjectIds: (string | null)[] };
type Entry = MemoCapture & {
  pinned: boolean;
  tags: string[];
  memoId: string;
  versionId: string;
  deletedAt: string | null;
  revisions: Revision[];
};
function version(body: DocumentSnapshot, subjectIds: (string | null)[], savedAt = new Date().toISOString()): Revision {
  return { body, subjectIds, savedAt, revisionId: crypto.randomUUID() };
}
function entry(first: Revision): Entry {
  return {
    pinned: false,
    tags: [],
    memoId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    createdAt: first.savedAt,
    originalCapturedAt: null,
    deletedAt: null,
    revisions: [first],
  };
}
function summary({ revisionId, savedAt, body }: Revision) {
  return { revisionId, savedAt, excerpt: Array.from(documentText(body)).slice(0, 160).join('') };
}
function row(memo: Entry) {
  const counts = documentChecklist(memo.revisions[0]!.body.doc);
  return {
    ...receipt(memo),
    ...summary(memo.revisions[0]!),
    ...(counts.total > 0 ? { checklist: counts } : {}),
    pinned: memo.pinned,
    tags: memo.tags,
    createdAt: memo.createdAt,
    originalCapturedAt: memo.originalCapturedAt,
    deletedAt: memo.deletedAt,
    restoreUntil: memo.deletedAt ? new Date(Date.parse(memo.deletedAt) + 30 * 86400000).toISOString() : null,
  };
}
function receipt(item: Entry) {
  return { memoId: item.memoId, revisionId: item.revisions[0]!.revisionId, versionId: item.versionId };
}
function fieldNotes() {
  const opening =
    'Low tide at the north jetty. Water barely reached the first step. The volunteer survey starts before the ferries run. We checked each nesting post against yesterday’s drawings.';
  const endings = [
    'The kingfisher crossed the flooded path. Leave the west gate closed.',
    'The KINGFISHER nested by the old footbridge. Move the marker downstream.',
  ];
  return Array.from({ length: 1154 }, (_, i) => {
    const end = endings[i - 1152];
    const stamp = new Date(Date.UTC(2026, 11, 1, 9) - Math.min(i, 1152) * 86_400_000).toISOString();
    const text = end
      ? [
          opening,
          'The tide chart was off by half an hour. A row of sandpipers followed the water back under the pier.',
          'Check the reed beds from the bank on the next walk. Record the distance from the new hide before leaving.',
          end,
        ].join('\n')
      : [
          'Counted the terns at dusk.',
          'The last ferry scattered a flock of gulls.',
          'Checked the water line below the old bridge.',
        ][i % 3] +
        ' Survey ' +
        (1152 - i);
    const item = entry(version(fromPlainText(text), [], stamp));
    if (end) item.memoId = '7b542e12-cf25-418a-9784-0264f1e4264' + (1154 - i);
    return { ...item, tags: ['Estuary'], pinned: !!end || i % 7 === 0 };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.memoId.localeCompare(a.memoId));
}
function uncheckedMemos() {
  function capture(day: number, text: string, hidden = false) {
    const body = structuredClone(fromMarkdownWithTasks(text, 'text').body);
    if (hidden) {
      const task = body.doc.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0];
      if (task) task.marks = [{ type: 'spoiler' }];
    }
    const stamp = new Date(Date.UTC(2026, 11, day, 8)).toISOString();
    return { ...entry(version(body, [], stamp)), tags: ['Fieldwork'] };
  }
  return [
    capture(
      26,
      'Weekend survey · North bank\n\n- [x] Dawn ferry\n  - [ ] Call **Robin**\n  - [ ] Call **Robin**\n- [x] Dusk ferry\n  - [ ] Call **Robin**',
    ),
    capture(
      25,
      'Weekend survey · Estuary\n\n- [x] Count the nests\n  - [ ] Send the tally to the warden\n- [ ] Wash boots',
    ),
    capture(24, 'Weekend survey · Mooring\n\n- [ ] Check the ropes'),
    capture(
      23,
      'Weekend survey · Packing\n\n- [ ] Boots\n- [ ] Notebook\n- [ ] Pencils\n- [ ] Binoculars\n- [ ] Compass\n- [ ] First aid kit',
    ),
    capture(
      22,
      'Weekend survey · Rookery. We moved the meeting point to avoid disturbing the birds. The ranger will share the new coordinates with the volunteers on the morning of the count.\n\n- [ ] Hidden location',
      true,
    ),
  ];
}

function surveyMemos() {
  const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  function survey(bank: string, done: boolean) {
    const base = fromPlainText('Weekend survey · ' + bank);
    return normalizeDocument({
      ...base,
      doc: withDocumentIds({
        type: 'doc',
        content: [
          paragraph('Weekend survey · ' + bank),
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: true },
                content: [
                  paragraph('Count the nests'),
                  {
                    type: 'taskList',
                    content: [
                      { type: 'taskItem', attrs: { checked: done }, content: [paragraph('Send the count to Robin')] },
                    ],
                  },
                ],
              },
              { type: 'taskItem', attrs: { checked: true }, content: [paragraph('Return the key')] },
            ],
          },
        ],
      }),
    });
  }
  function capture(body: DocumentSnapshot, day: number, tag: string, pinned = false) {
    const date = new Date(Date.UTC(2026, 11, 26 - day, 8)).toISOString();
    return { ...entry(version(body, [], date)), tags: [tag], pinned };
  }
  return [
    capture(survey('North bank', false), 0, 'Nests'),
    capture(survey('North bank', true), 1, 'Nests'),
    capture(fromPlainText('How to write a checklist in Markdown\n- [ ] Send the count to Robin'), 2, 'Workshop'),
    ...Array.from({ length: 128 }, (_, i) =>
      capture(fromPlainText('River level · ' + (130 - i) + ' cm'), i + 3, 'Estuary'),
    ),
    capture(survey('South bank', false), 131, 'Estuary', true),
  ];
}
const northSurvey = '0192f3a0-6c1e-7b2a-9d4e-000000000302';
const southSurvey = '0192f3a0-6c1e-7b2a-9d4e-000000000301';

function nestSurvey(memoId: string, corrected = false) {
  const north = memoId === northSurvey;
  const place = north ? 'North bank' : 'South bank';
  const location = north ? 'by the old ferry steps' : 'beside the willow';
  const result = `${place}: ${corrected ? 'two' : 'three'} occupied nests ${location}.`;
  return fromPlainText(
    [
      'Weekend survey',
      'We walked the river before the first ferry arrived. The water was low enough to see the bottom step.',
      'Robin drew a circle for each nest on the map. We watched from the path until the adults came back.',
      corrected ? result + ' Robin checked again.' : result,
    ].join('\n'),
  );
}

function relationMemos(relations: MemoRelations) {
  const capture = (text: string, day: number) =>
    entry(version(fromPlainText(text), [], new Date(Date.UTC(2026, 11, day, 8)).toISOString()));
  const correction = capture(
    "Reader's correction\nThe south bank report counted an empty nest. Only two nests were occupied.",
    27,
  );
  const reports = [northSurvey, southSurvey].map((memoId) => ({
    ...entry(version(nestSurvey(memoId), [], '2026-12-26T08:00:00.000Z')),
    memoId,
    tags: ['Nests'],
  }));
  const index = capture('Archive index\nField sketches and letters from the river team.', 25);
  const reply = capture("Ranger's reply\nThe original drawings are in the boathouse.", 24);
  const sketch = capture('Retired field sketch\nThe willow used to stand on an island.', 23);
  const now = Date.now();
  sketch.deletedAt = new Date(now).toISOString();
  relations.add(index.memoId, sketch.memoId);
  relations.add(reply.memoId, index.memoId);
  const drafts = Array.from({ length: 20 }, (_, i) => {
    const draft = capture('Field sketch ' + (20 - i) + ' · Working notes for the archive.', 22 - i);
    draft.deletedAt = new Date(now - (i + 1) * 1000).toISOString();
    relations.add(draft.memoId, index.memoId);
    return draft;
  });
  return [correction, ...reports, index, reply, sketch, ...drafts];
}

type Scenario =
  | 'checklists'
  | 'unchecked'
  | 'rounds'
  | 'views-changed'
  | 'views-renamed'
  | 'views-lost'
  | 'views-unknown'
  | 'views-interrupted'
  | 'task-duet'
  | 'task-rewritten'
  | 'task-tags'
  | 'task-retry'
  | 'relations'
  | 'relation-retry'
  | 'relation-changed'
  | 'append'
  | 'passage'
  | 'first-page'
  | 'pause'
  | 'tag-batch'
  | 'forms'
  | 'tags'
  | 'topics'
  | 'find'
  | 'calendar'
  | 'daily'
  | 'week'
  | 'week-carry'
  | 'removed'
  | 'archive'
  | 'recent'
  | 'lost'
  | 'offline'
  | 'conflict'
  | 'list-failed';

function taskConflict(mode: Scenario) {
  if (mode !== 'task-duet' && mode !== 'task-rewritten' && mode !== 'task-tags' && mode !== 'task-retry') return;
  const { body } = fromMarkdownWithTasks(
    'Estuary survey\n\nNorth bank\n\n- [ ] Call Robin\n\nSouth bank\n\n- [ ] Call Robin',
    'text',
  );
  const memo = entry(version(body, [], '2026-12-26T08:00:00.000Z'));
  memo.tags = ['Estuary'];
  const edits = mode === 'task-retry' ? ['task-duet', 'reopen'] : [mode];
  function saveElsewhere() {
    const edit = edits.shift();
    if (!edit) return;
    memo.tags = [...memo.tags, edit === 'reopen' ? 'Follow-up' : 'South'];
    memo.versionId = crypto.randomUUID();
    if (edit === 'task-tags') return;
    memo.pinned = true;
    const last = memo.revisions[0]!;
    // Clone the saved document so even the renamed task keeps its original IDs.
    const doc = structuredClone(last.body.doc);
    const [north, south] = doc.content!.flatMap((block) => (block.type === 'taskList' ? block.content! : []));
    south!.attrs!.checked = edit !== 'reopen';
    if (edit === 'task-rewritten') north!.content![0]!.content = [{ type: 'text', text: 'Call Morgan' }];
    memo.revisions.unshift(version(normalizeDocument({ ...last.body, doc }), last.subjectIds));
  }
  return { memo, saveElsewhere };
}

function setup(scenario: Scenario) {
  const change = scenario.startsWith('views-') ? scenario : undefined;
  const mode = change ? 'rounds' : scenario;
  const items =
    mode === 'find' || mode === 'topics' || mode === 'tags'
      ? fieldNotes()
      : mode === 'lost' || mode === 'offline'
        ? []
        : examples.map((text, index) =>
            entry(
              version(
                fromPlainText(text),
                index === 0 ? [knowledgeCreateSubject.id, null] : [],
                new Date(Date.UTC(2026, 11, 26, 17, 25) - Math.min(index, 19) * 4_600_000).toISOString(),
              ),
            ),
          );
  if (mode === 'first-page') {
    const id = (suffix: number) => '0192f3a0-6c1e-7b2a-9d4e-000000000' + suffix;
    const href =
      browserPublicOrigin() +
      hostedBookHref(id(661), 'en', {
        view: 'chapter',
        release: id(662),
        occurrence: id(663),
        bodyDocument: id(664),
        bodyRevision: id(665),
        bodySha256: 'a'.repeat(64),
        bodyLanguage: 'en',
      });
    const { body } = fromMarkdownWithTasks(
      '## The return journey\n\nCompare **the last train** with the first departure.\n\n- [x] Mark the platform\n- [ ] Ask Robin about the whistle',
      'text',
    );
    const note = structuredClone(body);
    note.doc.content!.push({
      type: 'paragraph',
      attrs: { id: crypto.randomUUID() },
      content: [
        { type: 'text', text: 'Return to chapter 8', marks: [{ type: 'link', attrs: { href } }] },
        { type: 'text', text: ' · ' },
        { type: 'text', text: 'Other reading', marks: [{ type: 'link', attrs: { href: 'https://example.org/reading' } }] },
      ],
    });
    items[0]!.revisions[0]!.body = normalizeDocument(note);
    items[1]!.revisions[0]!.body = fromMarkdownWithTasks(
      '## The empty platform\n\nThe *first* train leaves before dawn.\n\n> Read the timetable aloud.',
      'text',
    ).body;
    const hidden = structuredClone(
      fromPlainText('Private timetable\n' + 'Compare the departure boards. '.repeat(6) + '\nAn unreleased final line.'),
    );
    hidden.doc.content!.at(-1)!.content![0]!.marks = [{ type: 'spoiler' }];
    items[2]!.revisions[0]!.body = hidden;
  }
  if (mode === 'append') {
    items[0]!.revisions[0]!.body = fromPlainText(
      'Tuesday walk\nLook for the fox by the station.\nLook for the fox by the wheat field.\nPrivate travel arrangements.',
    );
    const hidden = structuredClone(
      fromPlainText('Travel diary\n' + 'Notes on the train journey. '.repeat(8) + '\nPrivate itinerary.'),
    );
    hidden.doc.content!.at(-1)!.content![0]!.marks = [{ type: 'spoiler' }];
    items[1]!.revisions[0]!.body = hidden;
  }
  if (mode === 'passage') items[1]!.revisions[0]!.body = fromPlainText(examples[0]!);
  items.forEach((memo, index) => {
    if (mode === 'tags') {
      if (index === 311) memo.tags = ['Harbor 港口', 'Harbor 港口/潮位'];
      if (index === 404) memo.tags = ['HARBOR 港口', 'Harbor 港口/船舶'];
      if (index === 501)
        memo.tags = [
          'Harbor dawn',
          'Harbor east',
          'Harbor ferry',
          'Harbor lights',
          'Harbor map',
          'Harbor north',
          'Harbor rail',
          'Harbor seals',
          'Harbor west',
          '潮汐 🌊',
        ];
      if (index === 602) {
        memo.tags = ['Harbor retired'];
        memo.deletedAt = new Date().toISOString();
      }
      return;
    }
    if (mode === 'find' || mode === 'topics') return;
    memo.pinned = index === 0 || index === 3 || index === 20;
    memo.tags =
      index === 0
        ? ['Illustrations', 'Seminar']
        : index === 1
          ? ['Research']
          : index === 2
            ? ['Characters', 'Garden']
            : index === 3
              ? ['Seminar']
              : index === 20
                ? ['Library']
                : [];
  });
  if (mode === 'daily' || mode === 'calendar') {
    // One local day through 23:58, including the extra hour in New York, and an older import.
    items.forEach((memo, index) => {
      const stamp = new Date(2026, 10, 1, 23, 58 - index * 69).toISOString();
      memo.createdAt = stamp;
      memo.revisions[0]!.savedAt = stamp;
    });
    const original = entry(
      version(fromPlainText('Return to the map before the next reading group.'), [], '2026-11-01T18:00:00.000Z'),
    );
    original.originalCapturedAt = '2025-10-16T12:00:00.000Z';
    original.tags = ['Reading group'];
    items.push(original);
    if (mode === 'calendar') {
      // A day search can encounter a full native window without a single match.
      for (let i = 0; i <= 128; i++) {
        const note = i === 128 ? 'The final observation of the lighthouse.' : 'Field entry ' + (129 - i);
        items.push(entry(version(fromPlainText(note), [], new Date(2026, 10, 1, 13, 0, -i).toISOString())));
      }
      const follow = entry(
        version(
          fromPlainText('Compare the map with the second printing.'),
          [],
          new Date(2025, 9, 18, 11).toISOString(),
        ),
      );
      const earlier = entry(
        version(fromPlainText('Ask about the missing island.'), [], new Date(2025, 9, 16, 0).toISOString()),
      );
      items.push(follow, earlier);
      items.sort((a, b) => memoCapturedAt(b).localeCompare(memoCapturedAt(a)));
    }
  }
  if (mode === 'week' || mode === 'week-carry') {
    const start = new Date(2026, 9, 26).toISOString();
    items.forEach((memo, index) => {
      const stamp = new Date(2026, 10, 1, 18, -index * 60 * 7).toISOString();
      memo.createdAt = stamp;
      memo.revisions[0]!.savedAt = stamp;
    });
    items[20]!.originalCapturedAt = start;
    const outside = new Date(Date.parse(start) - 1).toISOString();
    items.push(entry(version(fromPlainText('Outside this week.'), [], outside)));
  }
  if (mode === 'week-carry') {
    const shifts = [
      'North shift\nHigh tide at 17:20.\nPrivate call about next month.\nThree boats stayed overnight.',
      'South shift\nHigh tide at 17:20.\nPrivate call about next month.\nOne boat stayed overnight.',
      'Crew handover\n\n- [x] Return radios\n  - [ ] Charge the spare\n- [ ] Check the locker\n\nPrivate reminder about the rota.',
      'Weather log\n' +
        Array.from({ length: 34 }, (_, i) => 'Reading ' + (i + 1) + ' · ' + (13 + (i % 5)) + ' °C').join('\n'),
      'Gear log\nDry sacks ready.\nAsk Jean about the spare key.',
      'Inventory\nThree new lanterns.',
      'Bridge lights\nWest lamp working again.',
      'West bank\nNo change to the path.',
      'Supply run\nFuel arrived early.',
      'Dock survey\nTide gauge in place.',
      'Gauge archive\n' + 'Logged water temperature.\n'.repeat(1000) + 'End of archive.',
      'Closed survey\n' + 'The next paragraph is concealed. '.repeat(6) + '\nSealed details.',
      'Access withdrawn\nReturn to the shore.',
    ];
    shifts.forEach((text, i) => {
      const body = i === 2 ? fromMarkdownWithTasks(text, 'text').body : structuredClone(fromPlainText(text));
      if (i === 11) body.doc.content!.at(-1)!.content![0]!.marks = [{ type: 'spoiler' }];
      items[i]!.revisions[0]!.body = body;
    });
  }
  if (mode === 'forms') {
    const report = (text: string, mark?: 'spoiler' | 'link') => {
      const body = fromPlainText(text);
      if (!mark) return body;
      const doc = structuredClone(body.doc);
      const line = doc.content!.at(-1)!.content![0]!;
      line.marks = [
        mark === 'spoiler' ? { type: mark } : { type: mark, attrs: { href: 'https://example.org/private' } },
      ];
      return parseDocument({ ...body, doc });
    };
    items[0]!.revisions[0]!.body = report('River log\nStation: North\nTemperature: 12°C');
    items[1]!.revisions[0]!.body = report(
      'River log\nStation: North\n' + 'Field notes. '.repeat(14) + '\nPermit: confidential',
      'spoiler',
    );
    items[0]!.tags = ['River log', 'Morning'];
    items[1]!.tags = ['River log', 'Afternoon'];
    const stamp = '2026-11-17T10:00:00.000Z';
    const first = 'Field report\nStation: ___\nDepth (cm): 17\nObserver: Casey\nThe gate was unlocked.\n';
    for (const [index, tail] of ['Current: rapid', 'Turbidity: high'].entries()) {
      const source = entry(version(report(first + tail, 'link'), [knowledgeCreateSubject.id, null], stamp));
      source.memoId = '515a5b95-5a00-48d6-ac1b-4e0bfad05ad' + (2 - index);
      source.tags = ['River survey', 'Team A'];
      source.pinned = true;
      items.push(source);
    }
  }
  const interruptions = new Map<string, 'change' | 'reject' | 'lost'>();
  const relations = new MemoRelations();
  if (mode === 'relations' || mode === 'relation-retry' || mode === 'relation-changed')
    items.splice(0, items.length, ...relationMemos(relations));
  if (mode === 'unchecked' || mode === 'rounds') items.splice(0, items.length, ...uncheckedMemos());
  if (mode === 'rounds') {
    const north = items[0]!;
    north.memoId = 'fdfc77a7-482f-4101-a1cd-5a9925e61eb6';
    north.tags = ['North bank', 'Team A'];
    north.revisions[0]!.body = fromMarkdownWithTasks(
      'Weekend survey · North bank\n\n- [x] Dawn ferry: private result 17\n  - [ ] Call **Robin**\n  - [ ] Call **Robin**\n- [x] Dusk ferry\n  - [ ] Check the gate\n\nNotes: private landing point',
      'text',
    ).body;
    items[1]!.tags = ['Estuary'];
    items[2]!.tags = ['Mooring'];
    items[3]!.tags = ['Packing'];
    items[4]!.tags = ['Rookery'];
  }
  if (mode === 'checklists') items.splice(0, items.length, ...surveyMemos());
  const survey = taskConflict(mode);
  if (survey) items.splice(0, items.length, survey.memo);
  if (mode === 'tag-batch') {
    items.length = 0;
    const reports = [
      'Repaired the boardwalk by the inlet.',
      'Counted nests from the west bank.',
      'Collected the last water samples.',
      'Marked a new path around the reeds.',
      'Checked the flood gauge at the ferry.',
    ];
    for (let i = 0; i < 100; i++) {
      const memo = entry(
        version(
          fromPlainText('Volunteer log ' + (i + 1) + ' · ' + reports[i % reports.length]),
          i === 0 ? [knowledgeCreateSubject.id, null] : [],
          new Date(Date.UTC(2026, 11, 1, 10) - i * 86_400_000).toISOString(),
        ),
      );
      memo.tags = [i % 3 === 2 ? 'trip/2026' : 'trip/2025'];
      if (i % 5 === 1) memo.tags.push('Fieldwork');
      if (i === 3) memo.tags.push(...Array.from({ length: 11 }, (_, index) => 'Site ' + (index + 1)));
      if (i === 0) {
        memo.pinned = true;
        memo.originalCapturedAt = '2026-12-01T09:00:00.000Z';
      }
      if (i === 4) interruptions.set(memo.memoId, 'change');
      if (i === 6) interruptions.set(memo.memoId, 'reject');
      if (i === 7) interruptions.set(memo.memoId, 'lost');
      items.push(memo);
    }
  }
  if (mode === 'archive') {
    for (let i = 21; i < 137; i++) {
      const thought =
        i === 136
          ? 'In my first notebook I copied the drawing of the volcano. I thought it looked just like a little table. The next time I opened the book I noticed something new. The handwritten postscript explains the scale.'
          : 'Reading journal · ' + (137 - i) + ' — ' + examples[i % examples.length];
      const memo = entry(
        version(fromPlainText(thought), [], new Date(Date.UTC(2026, 11, 26, 17, 25) - i * 86_400_000).toISOString()),
      );
      memo.tags = i === 136 ? ['Sketches'] : ['Journal'];
      if (i === 136) memo.originalCapturedAt = '2025-10-16T12:00:00.000Z';
      items.push(memo);
    }
  }
  return {
    items,
    topics: mode === 'topics' ? new MemoTopics(items) : undefined,
    survey,
    relations,
    loseRelationReply: mode === 'relation-retry',
    changeSurvey: mode === 'relation-changed',
    passage:
      mode === 'passage'
        ? new Map([
            [items[2]!.memoId, { remove: false, reads: 0 }],
            [items[3]!.memoId, { remove: true, reads: 0 }],
          ])
        : undefined,
    interruptions,
    interrupted: mode === 'find',
    tagRetry: mode === 'tags',
    tagDelay: mode === 'tags',
    slow: mode === 'find',
    changedMatch:
      mode === 'unchecked' || mode === 'rounds'
        ? items[2]?.memoId
        : mode === 'find'
          ? items[1152]?.memoId
          : mode === 'forms'
            ? items[0]?.memoId
            : undefined,
    inspected: false,
    refuse: mode === 'pause',
    interruptedLookup: mode === 'unchecked' ? items[3]?.memoId : mode === 'pause' ? items[3]?.memoId : undefined,
    expired: mode === 'pause' ? items[2]?.memoId : mode === 'week-carry' ? items[12]?.memoId : undefined,
    correcting: mode === 'week-carry' ? items[0]?.memoId : undefined,
    lost: mode === 'lost' || mode === 'offline',
    retryOffline: mode === 'offline',
    failedRead: mode === 'offline' || mode === 'lost' || mode === 'week' || mode === 'forms',
    newRevision: mode === 'week' ? items[0]?.memoId : undefined,
    conflict: mode === 'conflict',
    removed: mode === 'removed',
    failedPage: mode === 'list-failed',
    failedMonth: mode === 'calendar',
    changedDay: mode === 'calendar',
    delayedCount: mode === 'calendar',
    viewChange: change,
    viewReadFailed: false,
    viewRetry: undefined as { key: string; body: string } | undefined,
    memoViews: {
      versionId: crypto.randomUUID(),
      views:
        mode === 'rounds'
          ? [
              {
                id: crypto.randomUUID(),
                name: 'Morning calls',
                filters: { tag: 'North bank', alsoTag: 'Team A', tasks: 'open' },
              },
              { id: crypto.randomUUID(), name: 'Estuary log', filters: { tag: 'Estuary', order: 'oldest' } },
            ]
          : [],
    } as MemoViews,
    viewCommands: new Map<string, { body: string; versionId: string }>(),
    commands: new Map<string, { content: string; value: ReturnType<typeof receipt> }>(),
  };
}
let active: ReturnType<typeof setup> | undefined;
export function prepareMemos(mode: Scenario) {
  const visit = setup(mode);
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

function page(items: unknown[], query: URLSearchParams) {
  const offset = Number(query.get('cursor') ?? 0);
  if (query.get('limit') !== '20' || !Number.isSafeInteger(offset) || offset < 0) return invalid;
  return {
    status: 200,
    items: items.slice(offset, offset + 20),
    next: items.length > offset + 20 ? String(offset + 20) : null,
    headers,
  };
}

const answer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = active;
  if (!visit) return;
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers };
  const id = match?.[1];
  const action = match?.[2];
  const item = visit.items.find((memo) => memo.memoId === id);
  const url = new URL(request.url);
  const query = url.searchParams;
  const search = url.pathname.endsWith(':search');
  if (search && request.method !== 'POST') return invalid;
  if (request.method === 'GET') {
    if (!id) {
      if (visit.failedPage) {
        visit.failedPage = false;
        return unavailable;
      }
      const trash = query.get('state') === 'trashed';
      const rows = visit.items.filter((memo) => Boolean(memo.deletedAt) === trash);
      if (trash) rows.sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!));
      return page(rows.map(row), query);
    }
    if (visit.expired === id) return { status: 403, code: 'forbidden', headers };
    if (!item || item.deletedAt) return missing;
    const passage = visit.passage?.get(id);
    if (passage && !action && ++passage.reads === 3) {
      if (passage.remove) {
        item.deletedAt = new Date().toISOString();
        return missing;
      }
      item.versionId = crypto.randomUUID();
      item.revisions.unshift(version(fromPlainText('The rose asks the pilot to remove the globe.'), []));
    }
    if (visit.interruptedLookup === id) {
      visit.interruptedLookup = undefined;
      return unavailable;
    }
    if (visit.failedRead) {
      visit.failedRead = false;
      return unavailable;
    }
    if (visit.correcting === id && visit.inspected) {
      visit.correcting = undefined;
      item.versionId = crypto.randomUUID();
      item.revisions.unshift(
        version(
          fromPlainText('North shift\nPrivate call rescheduled.\nHigh tide at 17:25.\nThree boats stayed overnight.'),
          [],
        ),
      );
    }
    if (visit.correcting === id) visit.inspected = true;
    if (visit.changedMatch === id) {
      if (visit.inspected) {
        visit.changedMatch = undefined;
        item.versionId = crypto.randomUUID();
        item.revisions.unshift(version(fromPlainText('Survey corrected on another device.'), []));
      } else visit.inspected = true;
    }
    if (visit.newRevision === id) {
      visit.newRevision = undefined;
      item.versionId = crypto.randomUUID();
      item.revisions.unshift(version(fromPlainText('Study the box illustration in both editions.'), []));
    }
    if (action === '/history') return page(item.revisions.map(summary), query);
    const rev = query.get('revisionId');
    const revision = rev ? item.revisions.find((r) => r.revisionId === rev) : item.revisions[0];
    if (!revision) return missing;
    const bytes = new TextEncoder().encode(serializeDocument(revision.body));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return {
      status: 200,
      ...receipt(item),
      ...revision,
      ...visit.topics?.detail(item, revision.subjectIds, !!rev),
      pinned: item.pinned,
      tags: item.tags,
      createdAt: item.createdAt,
      originalCapturedAt: item.originalCapturedAt,
      sha256,
      headers,
    };
  }
  const key = request.headers.get('idempotency-key');
  const input: unknown = await request.json();
  if (!isRecord(input) || active !== visit) return invalid;
  if (input.relations !== undefined) {
    if (!search) return invalid;
    const result = visit.relations.search(input, (memoId) => {
      const peer = visit.items.find((memo) => memo.memoId === memoId);
      return peer && !peer.deletedAt ? row(peer) : null;
    });
    return { ...result, headers };
  }
  const relation = input.relation === undefined || !id ? undefined : relationChange(input, id);
  if (input.relation !== undefined && (!relation || request.method !== 'PUT' || action)) return invalid;
  if (search) {
    if (isRecord(input.tagLookup)) {
      const { prefix, after } = input.tagLookup;
      if (typeof prefix !== 'string' || (after !== undefined && typeof after !== 'string')) return invalid;
      if (after && visit.tagRetry) {
        visit.tagRetry = false;
        return unavailable;
      }
      if (visit.tagDelay && prefix) await new Promise((resolve) => setTimeout(resolve, 350));
      const labels = new Map<string, string>();
      for (const memo of visit.items) {
        if (memo.deletedAt) continue;
        for (const label of memo.tags) {
          const folded = label.toLowerCase();
          if (
            folded.startsWith(prefix.toLowerCase()) &&
            !labels.has(folded) &&
            (!after || compareTagKeys(folded, after.toLowerCase()) > 0)
          )
            labels.set(folded, label);
        }
      }
      const keys = [...labels.keys()].sort(compareTagKeys);
      const tagPage = { labels: keys.slice(0, 8).map((key) => labels.get(key)!), more: keys.length > 8 };
      return { status: 200, items: [], next: null, examined: 0, tagPage, headers };
    }
    const bounds = input.dayBounds;
    if (Array.isArray(bounds) && bounds.length >= 2 && bounds.length <= 32 && bounds.every(memoInstant)) {
      if (visit.failedMonth) {
        visit.failedMonth = false;
        return unavailable;
      }
      const dayCounts = bounds
        .slice(1)
        .map((until, i) =>
          Math.min(
            21,
            visit.items.filter(
              (memo) => !memo.deletedAt && memoCapturedAt(memo) >= bounds[i]! && memoCapturedAt(memo) < until,
            ).length,
          ),
        );
      const changed = bounds.indexOf(new Date(2025, 9, 16).toISOString());
      if (visit.delayedCount && !visit.changedDay && changed >= 0 && dayCounts[changed] === 3) {
        visit.delayedCount = false;
        dayCounts[changed] = 2;
      }
      return { status: 200, items: [], next: null, examined: 0, dayCounts, headers };
    }
    if (visit.changedDay && input.from === new Date(2025, 9, 16).toISOString() && input.limit === 20) {
      visit.changedDay = false;
      visit.items.unshift(
        entry(
          version(fromPlainText('A second map arrived from the archive.'), [], new Date(2025, 9, 16, 17).toISOString()),
        ),
      );
      visit.items.sort((a, b) => memoCapturedAt(b).localeCompare(memoCapturedAt(a)));
    }
    const offset = Number(input.cursor ?? 0);
    if ((input.limit !== 20 && input.limit !== 1) || !Number.isSafeInteger(offset) || offset < 0) return invalid;
    const fold = (value: string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
    const tag = typeof input.tag === 'string' ? fold(input.tag) : '';
    const phrase = (value: string) => value.trim().replace(/\s+/gu, ' ').toLowerCase();
    const q = typeof input.q === 'string' ? phrase(input.q) : '';
    const tasks = input.tasks;
    if (tasks !== undefined && tasks !== 'open' && tasks !== 'done' && tasks !== 'any') return invalid;
    if (visit.slow && q && offset === 128) await new Promise((resolve) => setTimeout(resolve, 950));
    if (visit.interrupted && q && offset === 256) {
      visit.interrupted = false;
      return unavailable;
    }
    const topic = input.topic === undefined ? undefined : visit.topics?.subject(input.topic, offset > 0);
    if (input.topic !== undefined && !topic) return missing;
    const candidates = visit.items.filter(
      (entry) =>
        !entry.deletedAt &&
        (tag || tasks || input.pinned === undefined || entry.pinned === input.pinned) &&
        (tag || !tasks || matchesChecklist(tasks, row(entry).checklist)) &&
        (typeof input.from !== 'string' || memoCapturedAt(entry) >= input.from) &&
        (typeof input.until !== 'string' || memoCapturedAt(entry) < input.until) &&
        (!tag || entry.tags.some((label) => fold(label) === tag)),
    );
    if (input.order === 'oldest') candidates.reverse();
    let at = offset;
    const items: ReturnType<typeof row>[] = [];
    while (at < candidates.length && at - offset < 128 && items.length < input.limit) {
      const candidate = candidates[at++]!;
      if (topic && !candidate.revisions[0]!.subjectIds.includes(topic)) continue;
      if (input.pinned !== undefined && candidate.pinned !== input.pinned) continue;
      if (q && !phrase(documentText(candidate.revisions[0]!.body)).includes(q)) continue;
      const summary = row(candidate);
      if (matchesChecklist(tasks, summary.checklist)) items.push(summary);
    }
    return { status: 200, items, examined: at - offset, next: at < candidates.length ? String(at) : null, headers };
  }
  if (!key) return invalid;
  if (visit.refuse) {
    visit.refuse = false;
    return invalid;
  }
  const change = relation ? { expectedVersionId: input.expectedVersionId, relation } : input;
  const content = JSON.stringify([request.url, request.method, change]);
  const prior = visit.commands.get(key);
  if (prior && visit.retryOffline && prior.content === content) {
    visit.retryOffline = false;
    return unavailable;
  }
  if (prior)
    return prior.content === content
      ? { status: 200, ...prior.value, headers }
      : { status: 422, code: 'idempotency_conflict', headers };
  let next: Entry;
  if (!id) {
    next = entry(version(parseDocument(input.body), []));
    const { originalCapturedAt } = input;
    if (originalCapturedAt !== undefined) {
      if (!memoInstant(originalCapturedAt) || originalCapturedAt > next.createdAt) return invalid;
      next.originalCapturedAt = originalCapturedAt;
    }
    visit.items.push(next);
    visit.items.sort((a, b) => memoCapturedAt(b).localeCompare(memoCapturedAt(a)) || b.memoId.localeCompare(a.memoId));
  } else {
    if (!item) return missing;
    if (input.originalCapturedAt !== undefined) return invalid;
    const last = item.revisions[0]!;
    if (Array.isArray(input.tags) && visit.interruptions.size) {
      await new Promise((resolve) => setTimeout(resolve, 180));
      const interrupt = visit.interruptions.get(item.memoId);
      visit.interruptions.delete(item.memoId);
      if (interrupt === 'reject') return invalid;
      if (interrupt === 'lost') visit.lost = true;
      if (interrupt === 'change') {
        item.tags.push('Water quality');
        item.pinned = true;
        item.versionId = crypto.randomUUID();
        item.revisions.unshift(
          version(fromPlainText('Volunteer log 5 · Corrected the flood gauge reading.'), last.subjectIds),
        );
      }
    }
    if (visit.removed && request.method === 'PUT') {
      visit.removed = false;
      item.deletedAt = new Date().toISOString();
      item.versionId = crypto.randomUUID();
      return missing;
    }
    if (visit.conflict && request.method === 'PUT') {
      visit.conflict = false;
      item.revisions.unshift(version(fromPlainText('A new reading from the other device.'), last.subjectIds));
      item.versionId = crypto.randomUUID();
    }
    if (
      visit.survey?.memo === item &&
      request.method === 'PUT' &&
      !action &&
      !relation &&
      input.link === undefined &&
      !item.deletedAt &&
      item.versionId === input.expectedVersionId &&
      (input.body !== undefined || Array.isArray(input.tags) || typeof input.pinned === 'boolean')
    )
      visit.survey.saveElsewhere();
    if (item.versionId !== input.expectedVersionId) return stale;
    if (Boolean(item.deletedAt) !== (action === ':restore')) return missing;
    if (action === ':trash') item.deletedAt = new Date().toISOString();
    else if (action === ':restore') item.deletedAt = null;
    else if (relation) {
      if ('add' in relation) {
        const target = visit.items.find((memo) => memo.memoId === relation.add);
        if (!target || target.deletedAt) return missing;
        if (visit.changeSurvey && (target.memoId === southSurvey || target.memoId === northSurvey)) {
          visit.changeSurvey = false;
          target.revisions.unshift(version(nestSurvey(target.memoId, true), target.revisions[0]!.subjectIds));
          target.versionId = crypto.randomUUID();
        }
        if (target.versionId !== relation.expectedTargetVersionId) return stale;
        if (!visit.relations.add(item.memoId, target.memoId)) return invalid;
        if (visit.loseRelationReply) {
          visit.loseRelationReply = false;
          visit.lost = true;
        }
      } else if (!visit.relations.remove(item.memoId, relation.remove)) return missing;
    } else {
      const links = [...last.subjectIds];
      if (isRecord(input.link)) {
        if (typeof input.link.add === 'string' && !links.includes(input.link.add)) links.push(input.link.add);
        else if (typeof input.link.remove === 'number') links.splice(input.link.remove, 1);
        else return invalid;
      }
      if (input.body || input.link)
        item.revisions.unshift(version(input.body ? parseDocument(input.body) : last.body, links));
    }
    item.versionId = crypto.randomUUID();
    next = item;
  }
  if (typeof input.pinned === 'boolean') next.pinned = input.pinned;
  if (Array.isArray(input.tags)) next.tags = [...input.tags];
  const value = receipt(next);
  visit.commands.set(key, { content, value });
  if (visit.lost) {
    visit.lost = false;
    return unavailable;
  }
  return { status: 200, ...value, headers };
};
export const routes: FakeRoute[] = ['GET', 'PUT', 'POST'].map((method) => ({ method, path, story: answer }));
for (const method of ['GET', 'PUT']) {
  routes.push({
    method,
    path: '/v1/accounts/' + knowledgeCreateAccount + '/knowledge/memo-views',
    story: async ({ request }) => {
      const visit = active;
      if (!visit) return;
      if (
        storyAccountId() !== knowledgeCreateAccount ||
        request.headers.get('authorization') !== 'Bearer recorded-story-token'
      )
        return { status: 403, code: 'forbidden', headers };
      if (method === 'GET') {
        if (visit.viewReadFailed) {
          visit.viewReadFailed = false;
          return unavailable;
        }
        return { status: 200, ...visit.memoViews, headers };
      }
      const key = request.headers.get('idempotency-key');
      const input: unknown = await request.json();
      if (!key || !isRecord(input) || active !== visit) return invalid;
      const body = JSON.stringify(input);
      const saved = visit.viewCommands.get(key);
      if (saved) return saved.body === body ? { status: 200, versionId: saved.versionId, headers } : invalid;
      const change = visit.viewChange;
      visit.viewChange = undefined;
      if (change === 'views-unknown') {
        visit.viewRetry = { key, body };
        return unavailable;
      }
      if (visit.viewRetry && (key !== visit.viewRetry.key || body !== visit.viewRetry.body)) return invalid;
      visit.viewRetry = undefined;
      if (change && change !== 'views-lost') {
        const [first, second] = visit.memoViews.views;
        if (!first || !second) return invalid;
        visit.memoViews = memoViewSet(crypto.randomUUID(), [
          { ...first, ...(change === 'views-renamed' ? { name: 'Dawn patrol' } : { filters: { tag: 'Mooring' } }) },
          { ...second, name: 'Estuary notes' },
          { id: crypto.randomUUID(), name: 'Evening rounds', filters: { tag: 'Rookery' } },
        ]);
        visit.viewReadFailed = change === 'views-interrupted';
      }
      if (input.expectedVersionId !== visit.memoViews.versionId) return stale;
      const versionId = crypto.randomUUID();
      try {
        visit.memoViews = memoViewSet(versionId, input.views);
      } catch {
        return invalid;
      }
      visit.viewCommands.set(key, { body, versionId });
      if (change === 'views-lost') return unavailable;
      return { status: 200, versionId, headers };
    },
  });
}
routes.push({
  method: 'GET',
  path: '/v1/subjects/previews',
  story: ({ request }) => {
    if (active?.topics)
      return {
        status: 200,
        previews: active.topics.previews(new URL(request.url).searchParams.get('ids')?.split(',') ?? []),
        headers,
      };
    const { id: original, type, labels, cover } = knowledgeCreateSubject;
    if (!active || new URL(request.url).searchParams.get('ids') !== original) return;
    const language = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
    const value = Object.entries(labels).find(([key]) => key === language)?.[1] ?? labels.en;
    return {
      status: 200,
      previews: [
        { original, summary: { id: original, types: [type], label: { value, language }, cover }, artwork: [] },
      ],
      headers,
    };
  },
});
