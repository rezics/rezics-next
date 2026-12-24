import { fromPlainText } from '@rezics/document';
import type { TemplateCommand, TemplateDetail } from '@rezics/document/template-library';
import { instantiateTemplate, templateInputSchema, type TemplateDefinition } from '@rezics/document/templates';
import type { FakeRoute } from '../fake-modules';

let active = false;
const saved = new Set<string>();
export function enableTemplateLibrary() {
  saved.clear();
  active = true;
  return () => {
    active = false;
  };
}

const titles = [
  'Reading journal',
  'Reading journal for a second reading — what changed when you already knew the ending?',
  'Film club notes',
  'Concert diary',
  'Translation comparison',
  'Chapter discussion',
  'First impressions',
  'Field notes',
  'Character study',
  'Poetry workshop',
  'Museum visit',
  'End of season review',
  'Game night',
  'Favourite passages',
  'Weekly listening',
  'Book club questions',
  'Director spotlight',
  'Podcast notes',
  'Short story discussion',
  'Exhibition review',
  'Reading group retrospective',
];
export const journalId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const definition: TemplateDefinition = {
  format: 1,
  body: fromPlainText('What stayed with me\n{{note}}\n\nFor discussion\n{{question}}', 'blocks'),
  fields: [
    { key: 'note', type: 'text', required: true, label: 'What stayed with you?' },
    { key: 'question', type: 'text', required: false, label: 'What would you ask the group?' },
  ],
};
function library(): TemplateDetail[] {
  return titles.map((title, index) => ({
    title,
    id: journalId.slice(0, -3) + String(index + 1).padStart(3, '0'),
    ownerId: '0192f3a0-6c1e-7b2a-9d4e-000000000100',
    realmId: null,
    description: index ? '' : 'Keep a passage in your own words and bring a question to the next meeting.',
    language: 'en',
    kind: 'document',
    tags: index ? [] : ['reading', 'discussion'],
    subjectIds: [],
    revision: 3,
    published: 3,
    latest: 3,
    version: 4,
    editable: false,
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
  }));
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
      const start = q.has('cursor') ? 20 : 0;
      const rows = library().filter(
        (row) =>
          ((q.get('scope') ?? 'public') === 'public' || (q.get('scope') === 'saved' && row.saved)) &&
          row.title.toLowerCase().includes((q.get('q') ?? '').toLowerCase()) &&
          (!q.has('tag') || row.tags.includes(q.get('tag')!)) &&
          (!q.has('language') || q.get('language') === row.language) &&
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
