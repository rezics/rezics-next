import { beforeAll, expect, test } from 'bun:test';
import { audit } from './audit.ts';

let report: Awaited<ReturnType<typeof audit>>;
beforeAll(async () => {
  report = await audit();
});

const tool = (name: string) => report.tools.find((entry) => entry.name === name)!;
const path = (name: string, selection: string) =>
  tool(name).pairing.paths.find((entry) => entry.selection === selection)!;
const scopes = (name: string) => tool(name).pairing.paths[0]?.scopes?.toSorted();

test('offline paths separate optional sources, paired restrictions and extra host requirements', () => {
  const paths = tool('reading_choices').pairing.paths;
  const selected = (source: string) => paths.find((path) => path.selection === source)!.scopes;
  expect(selected('catalogue')).toEqual(['agent_subjects:read']);
  expect(selected('catalogue with includeLibrary')?.toSorted()).toEqual([
    'agent_library:read',
    'agent_progress:read',
    'agent_subjects:read',
  ]);
  expect(selected('shelf / owned / planned')).toContain('agent_collections:read');
  expect(tool('collection_designation_get').pairing).toMatchObject({
    status: 'partial',
    paths: [
      { selection: 'collection_designation.get', scopes: ['agent_collections:read'] },
      { selection: 'subject_designation.get', outside: ['subject_designation.get'] },
    ],
  });
  expect(report.pairing.manualOnly).toContain('collection_designation_put');
  for (const id of ['collection_designation.put', 'notifications.mark_seen'])
    expect(report.operations.find((row) => row.operationId === id)?.pairing).toBeNull();
  const filters = tool('collection_member_list').pairing.paths;
  expect(filters.find((row) => row.selection === 'presence')?.scopes?.toSorted()).toEqual([
    'agent_collections:read',
    'agent_library:read',
    'agent_progress:read',
  ]);
  expect(filters.find((row) => row.selection === 'holding')?.scopes).not.toContain('agent_progress:read');
  expect(tool('collection_member_reading').pairing.paths[0]?.scopes).toContain('agent_collections:read');

  const preferences = report.operations.find((row) => row.operationId === 'account.set_preferences')!;
  expect(preferences.tools).toContain('notification_preference_set');
  expect(preferences.pairedTools).not.toContain('notification_preference_set');
  expect(preferences.pairedTools).toContain('feed_configuration_save');
  expect(report.pairing.manualOnly).toContain('notification_preference_set');
  expect(report.pairing.guestWithoutPairing).toContain('knowledge_public_export');
  expect(report.separateHosts.some((host) => host.tools.includes('discussion_publish'))).toBe(true);
});

test('related Book arrivals use Subject links and forward evidence independently of revision watches', () => {
  const links = ['subject.get', 'subject.links', 'subject.relations'];
  expect(path('changes_check', 'related_books')).toMatchObject({ operations: links, scopes: ['agent_subjects:read'] });
  expect(path('changes_check', 'subject').operations).toEqual(['subject.list_revisions']);
  for (const id of links)
    expect(report.operations.find(({ operationId }) => operationId === id)?.pairedTools).toContain('changes_check');
});

test('a publication watch and an exact placement can read a release without private Studio authority', () => {
  expect(path('changes_check', 'publication')).toMatchObject({
    operations: ['hosted_catalogue.get'],
    scopes: ['agent_progress:read'],
  });
  expect(path('changes_check', 'publication with chapter')).toMatchObject({
    operations: ['hosted_catalogue.get', 'hosted_catalogue.resolve_metadata'],
    scopes: ['agent_progress:read'],
  });
  expect(path('changes_check', 'manuscript').scopes).toEqual(['agent_studio:read']);
  expect(tool('studio_placement').pairing.status).toBe('partial');
  expect(path('studio_placement', 'publication').scopes).toEqual(['agent_progress:read']);
  expect(path('studio_placement', 'private manuscript structure').missingAction).toContain('manuscript:revise');
  expect(path('studio_placement', 'private Post structure').missingAction).toContain('post:revise');
});

test('bookmark lookup, opening a passage and verifying a save have distinct native links', () => {
  expect(path('library_hosted_bookmarks', 'directory').operations).toEqual(['passage_bookmarks.directory']);
  expect(path('library_hosted_bookmarks', 'edition').operations).toEqual(['passage_bookmarks.list']);
  for (const name of ['library_hosted_bookmark_open', 'library_hosted_bookmark_preview']) {
    expect(tool(name).pairing.paths[0]).toMatchObject({
      operations: ['hosted_catalogue.occurrence_body', 'passage_bookmarks.list'],
      scopes: ['agent_progress:read'],
    });
  }
  expect(path('library_hosted_bookmark_preview', 'prepare bookmark save')).toMatchObject({
    operations: ['hosted_catalogue.occurrence_body', 'passage_bookmarks.list'],
    scopes: ['agent_progress:read', 'agent_progress:write'],
  });
  expect(tool('library_hosted_bookmark_save').pairing.paths[0]).toMatchObject({
    operations: ['passage_bookmarks.list', 'passage_bookmarks.save'],
    scopes: ['agent_progress:read', 'agent_progress:write'],
  });
});

test('an editable goal preview checks write permission without linking to a PUT request', () => {
  const both = ['agent_progress:read', 'agent_progress:write'];
  expect(path('library_yearly_goal', 'read target').scopes).toEqual(['agent_progress:read']);
  expect(path('library_yearly_goal', 'prepare target change')).toMatchObject({
    operations: ['library_yearly_goal.read'],
    scopes: both,
  });
  const update = report.operations.find(({ operationId }) => operationId === 'library_yearly_goal.update')!;
  expect(update.pairedTools).toEqual(['library_yearly_goal_clear', 'library_yearly_goal_save']);
  expect(tool('library_yearly_goal_clear').profiles.paired?.access).toBe('discard');
  expect(scopes('library_yearly_goal_progress')).toEqual(['agent_progress:read']);
});

test('restoring an entry checks the current Subject separately from the status audience', () => {
  const both = ['agent_library:read', 'agent_library:write'];
  expect(path('library_entry_restore_preview', 'public Subject').scopes).toEqual(['agent_library:read']);
  expect(path('library_entry_restore', 'public Subject').scopes).toEqual(both);
  expect(path('library_entry_restore', 'nonpublic Subject')).toMatchObject({
    action: ['library_entry_state_history.review', 'subject:read'],
    also: [['library_entry_state_history.restore', 'subject:read']],
    scopes: [...both, 'agent_subjects:read'],
  });
  expect(report.pairing.manualOnly).toContain('library_operation_restore_entry');
});

test('table citations need note reads while plain table reads and a creation receipt stay independent', () => {
  expect(scopes('knowledge_tables')).toEqual(['agent_tables:read']);
  expect(scopes('knowledge_table')).toEqual(['agent_tables:read']);
  expect(scopes('knowledge_table_prepare_create')).toEqual(['agent_notes:read']);
  expect(scopes('knowledge_table_create')).toEqual(['agent_notes:read', 'agent_tables:create']);
  expect(scopes('knowledge_table_prepare_revision')).toEqual(['agent_notes:read', 'agent_tables:read']);
  expect(scopes('knowledge_table_revise')).toEqual(['agent_notes:read', 'agent_tables:read', 'agent_tables:revise']);
  const note = report.operations.find(({ operationId }) => operationId === 'knowledge_document.private_read')!;
  expect(note.pairedTools.filter((name) => name.startsWith('knowledge_table'))).toEqual([
    'knowledge_table_create',
    'knowledge_table_prepare_create',
    'knowledge_table_prepare_revision',
    'knowledge_table_revise',
  ]);
});
