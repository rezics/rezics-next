import { fromPlainText } from '@rezics/document';
import type { TemplateCommand, TemplateDetail } from '@rezics/document/template-library';
import { instantiateTemplate, templateInputSchema, type TemplateDefinition } from '@rezics/document/templates';
import type { FakeRoute } from '../fake-modules';

let active = false;
let changeOnEdit = false;
let updateOnUse = false;
let updated = false;
const saved = new Set<string>();
export function enableTemplateLibrary() {
  saved.clear();
  changeOnEdit = false;
  sparseGallery = false;
  updateOnUse = false;
  updated = false;
  active = true;
  return () => {
    active = false;
  };
}

let sparseGallery = false;
export function prepareSparseGallery() {
  const release = enableTemplateLibrary();
  sparseGallery = true;
  return release;
}

export function changeJournalOnEdit() {
  const release = enableTemplateLibrary();
  changeOnEdit = true;
  return release;
}
export function changeJournalOnUse() {
  const cleanup = enableTemplateLibrary();
  updateOnUse = true;
  return cleanup;
}

const prompts = [
  ['Reading journal', 'What stayed with you?', 'What would you ask the group?'],
  [
    'Reading journal for a second reading — what changed when you already knew the ending?',
    'Which detail did you overlook?',
    'How does it change the ending?',
  ],
  ['Film club notes', 'Which scene would you replay?', 'What does the camera hide?'],
  ['Concert diary', 'Where did you sit?', 'What did the room sound like?'],
  ['Translation comparison', 'Which passage reads differently?', 'How does the voice change?'],
  ['Chapter discussion', 'What has changed for the narrator?', 'What might happen next?'],
  ['First impressions', 'How did the opening feel?', 'Will you continue?'],
  ['Field notes', 'What did you notice?', 'What will you check next time?'],
  ['Character study', 'What does this character want?', 'What gets in the way?'],
  ['Poetry workshop', 'Which image stands out?', 'How does the rhythm affect it?'],
  ['Museum visit', 'Which exhibit held your attention?', 'What did you learn?'],
  ['End of season review', 'What is still unresolved?', 'Which story would you follow?'],
  ['Game night', 'Which move surprised you?', 'What would you try next time?'],
  ['Favourite passages', 'Which passage did you mark?', 'Why revisit it?'],
  ['Weekly listening', 'What was on repeat?', 'Who would you share it with?'],
  ['Book club questions', 'What divides the group?', 'Which passage might help?'],
  ['Director spotlight', 'What makes this director distinctive?', 'Where else do you see that?'],
  ['Podcast notes', 'What idea was new to you?', 'Which claim needs more evidence?'],
  ['Short story discussion', 'What does the title suggest?', 'Did the last line change that?'],
  ['Exhibition review', 'Which works belong together?', 'How would you arrange them?'],
  ['Reading group retrospective', 'Which conversation changed your mind?', 'What should the group read next?'],
] as const;
export const journalId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
function library(): TemplateDetail[] {
  return prompts.map(([title, first, second], index) => {
    const changed = updated && !index;
    const note = changed ? 'Which scene would you read aloud?' : first;
    const question = changed ? 'Why did you choose it?' : second;
    const revision = changed ? 4 : index ? 1 : 3;
    const definition: TemplateDefinition = {
      format: 1,
      body: fromPlainText((index || changed ? note : 'What stayed with me') + '\n{{note}}\n{{question}}', 'blocks'),
      fields: [
        { key: 'note', type: 'text', required: true, label: note },
        { key: 'question', type: 'text', required: false, label: question },
      ],
    };
    return {
      title,
      id: journalId.slice(0, -3) + String(index + 1).padStart(3, '0'),
      ownerId: '0192f3a0-6c1e-7b2a-9d4e-000000000100',
      realmId: null,
      description:
        index || changed ? note : 'Keep a passage in your own words and bring a question to the next meeting.',
      language: 'en',
      kind: 'document',
      tags: index ? [] : ['reading', 'discussion'],
      subjectIds: [],
      revision,
      published: changeOnEdit && changed ? 3 : revision,
      latest: revision,
      version: revision + 1,
      editable: changeOnEdit && !index,
      visibility: 'public',
      retired: false,
      source: null,
      history: [],
      nextHistory: null,
      saved: saved.has(title),
      uses: 105 - index * 5,
      saves: 20 - index + Number(saved.has(title)),
      updatedAt: new Date(Date.UTC(2026, 5, 21 - index)).toISOString(),
      definition,
      inputSchema: templateInputSchema(definition),
    };
  });
}
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/templates/capabilities',
    story: () => (active ? { status: 200, mode: 'active', kinds: ['document'], schema: {} } : undefined),
  },
  {
    method: 'GET',
    path: '/v1/templates',
    story: ({ request }) => {
      if (!active) return;
      const q = new URL(request.url).searchParams;
      if (sparseGallery && !q.has('cursor')) return { status: 200, items: [], next: 'filtered', canManageRealm: false };
      const start = q.get('cursor') === 'more' ? 20 : 0;
      const rows = library().filter(
        (row) =>
          ((q.get('scope') ?? 'public') === 'public' || (q.get('scope') === 'saved' && row.saved)) &&
          row.title.toLowerCase().includes((q.get('q') ?? '').toLowerCase()) &&
          (!q.has('tag') || row.tags.includes(q.get('tag')!)) &&
          (!q.has('language') || q.get('language') === row.language) &&
          (!q.has('ownerId') || q.get('ownerId') === row.ownerId) &&
          !q.has('subjectId') &&
          q.get('kind') !== 'board',
      );
      return {
        status: 200,
        items: rows.slice(start, start + 20),
        next: rows.length > start + 20 ? 'more' : null,
        canManageRealm: false,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/templates\/([\da-f-]+)$/,
    story: ({ request, match }) => {
      if (!active) return;
      const row = library().find((item) => item.id === match?.[1]);
      const revision = new URL(request.url).searchParams.get('revision');
      return row && (!revision || revision === String(row.revision)) ? { status: 200, ...row } : { status: 404 };
    },
  },
  {
    method: 'POST',
    path: '/v1/templates',
    story: async ({ request }) => {
      if (!active) return;
      const command = (await request.json()) as TemplateCommand;
      if (!('id' in command)) return { status: 409 };
      const row = library().find((item) => item.id === command.id);
      if (row && command.action === 'save') {
        if (command.saved) saved.add(row.title);
        else saved.delete(row.title);
        return { status: 200, id: row.id, version: row.version, revision: row.revision };
      }
      if (row?.id === journalId && command.action === 'edit' && changeOnEdit) {
        if (!updated) {
          updated = true;
          return { status: 409 };
        }
        if (command.version !== row.version) return { status: 409 };
        return { status: 200, id: row.id, version: row.version + 1, revision: row.revision + 1 };
      }
      if (row?.id === journalId && command.action === 'use' && updateOnUse && !updated) {
        updated = true;
        return { status: 409 };
      }
      if (!row || command.action !== 'use' || command.revision !== row.revision) return { status: 409 };
      return {
        status: 200,
        id: row.id,
        version: row.version,
        revision: row.revision,
        body: instantiateTemplate(row.definition, command.inputs),
      };
    },
  },
];
