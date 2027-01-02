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

test('each Settings start exposes its example with a single read grant on a fresh host', () => {
  expect(new Set(report.starts.map(({ id }) => id)).size).toBe(8);
  for (const start of report.starts) {
    expect(start.scopes).toEqual([expect.stringMatching(/^agent_[a-z_]+:read$/)]);
    expect(start.command).toBe(
      'export REZICS_AGENT_TOPICS=api,' + start.topic + ' REZICS_AGENT_ACCESS=read\n' +
        'rezics-agent connect --name "Reading desk" --scope ' + start.scopes[0],
    );
    expect(start.privateTools).toContain(start.tool);
    expect(start.grantOperations.length).toBeGreaterThan(0);
    expect(start.paths.length).toBeGreaterThan(0);
    for (const path of start.paths) expect(path.scopes).toEqual([...start.scopes]);
  }
  expect(report.starts.find((row) => row.id === 'year')?.paths.map((path) => path.selection)).toEqual([
    'read or abandoned',
  ]);
  const feeds = report.starts.find((row) => row.id === 'feeds')!;
  expect(feeds.grantOperations).toContain('account.read_preferences');
  expect(feeds.grantOperations).not.toContain('account.set_preferences');
  const shelf = report.starts.find((row) => row.id === 'shelf')!;
  expect(shelf.grantOperations).not.toContain('library_label.consolidation_apply');
});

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

test('Page operations share endpoints without grouping release and setup permissions', () => {
  expect(scopes('blog_draft')).toEqual(['agent_blog:read']);
  expect(scopes('blog_write')).toEqual(['agent_blog:draft']);
  expect(scopes('blog_release')).toEqual(['agent_blog:draft', 'agent_blog:publish']);
  expect(scopes('page_configure')).toEqual(['agent_blog:draft', 'agent_blog:manage']);
  for (const name of ['blog_trash', 'blog_comment', 'page_follow']) expect(report.pairing.manualOnly).toContain(name);
});

test('community discovery separates author lookup, joint Subject reads and private classifications', () => {
  const community = ['agent_community:read'];
  const joint = ['agent_community:read', 'agent_subjects:read'];
  expect(scopes('subject_contexts')).toEqual(['agent_subjects:read']);
  expect(scopes('follow_target')).toEqual(community);
  for (const kind of ['opening', 'reply']) expect(path('author_discussions', kind).scopes).toEqual(community);
  for (const name of ['subject_discussions', 'subject_discussion_search']) expect(scopes(name)).toEqual(joint);
  for (const name of ['realm_discussions', 'realm_discussion_search']) {
    expect(tool(name).pairing.status).toBe('partial');
    expect(path(name, 'public directory').scopes?.toSorted()).toEqual(joint);
    expect(path(name, 'private directory').outside).toEqual(path(name, 'private directory').operations);
  }
  expect(scopes('discussion_post')).toEqual(community);
});

test('related Book arrivals use Subject links and forward evidence independently of revision watches', () => {
  const links = ['subject.get', 'subject.links', 'subject.relations'];
  expect(path('changes_check', 'related_books')).toMatchObject({ operations: links, scopes: ['agent_subjects:read'] });
  expect(path('changes_check', 'subject').operations).toEqual(['subject.list_revisions']);
  for (const id of links)
    expect(report.operations.find(({ operationId }) => operationId === id)?.pairedTools).toContain('changes_check');
});

test('new completions and retrospective volume checks have distinct request paths', () => {
  expect(path('changes_check', 'completions')).toMatchObject({
    operations: ['library_completion.list'],
    scopes: ['agent_library:read', 'agent_progress:read'],
  });
  expect(path('rule_preview', 'read_next').operations).not.toContain('library_completion.list');
  expect(path('rule_preview', 'read_next with new completions').operations).toContain('library_completion.list');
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

test('reading reports and shelves request rating reads only when comparing scores', () => {
  const library = 'agent_library:read';
  const ratings = 'agent_ratings:read';
  const progress = 'agent_progress:read';
  expect(path('reading_report', 'read or abandoned').scopes).toEqual([progress]);
  expect(path('reading_report', 'compare scores').scopes).toEqual([ratings, progress]);
  expect(path('reading_report', 'planned').scopes).toEqual([library, progress]);
  expect(path('reading_report', 'owned with score comparison')).toMatchObject({
    action: ['library_reading_insights.report', 'progress_session:list', 'copy:list', 'rating:vote'],
    scopes: [library, ratings, progress],
  });
  expect(path('library_entry_ordered', 'personalScore').scopes).toEqual([library, ratings, progress]);
});

test('reading shared evidence and changing a shared vote use separate channels', () => {
  expect(path('rating_aggregate', 'public evidence').scopes).toEqual(['agent_subjects:read']);
  expect(path('rating_aggregate', 'protected Realm').scopes).toEqual(['agent_subjects:read', 'agent_community:read']);
  expect(scopes('rating_vote_preview')).toEqual(['agent_ratings:read']);
  const host = report.separateHosts.find(({ tools }) => tools.includes('rating_vote_edit'));
  expect(host?.acceptsPairing).toBe(false);
  for (const id of ['rating.vote_put', 'rating.vote_delete'])
    expect(report.operations.find((row) => row.operationId === id)?.pairing).toBeNull();
});

test('a nonpublic Subject needs a grant on the retained plan and the label change', () => {
  const branch = path('library_label_consolidation_apply', 'nonpublic Subject');
  expect(branch.scopes).toEqual(['agent_library:read', 'agent_labels:write', 'agent_subjects:read']);
  expect([branch.action, ...(branch.also ?? [])]).toEqual(
    expect.arrayContaining([
      ['library_label.consolidation_result', 'subject:read'],
      ['library_label.consolidation_apply', 'subject:read'],
    ]),
  );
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

test('reviewing session and presence filters requires progress on both status and outcome reads', () => {
  const basic = ['agent_library:read', 'agent_collections:read'];
  const progress = ['agent_library:read', 'agent_progress:read', 'agent_collections:read'];
  expect(path('library_operation_get', 'status (holding filter)').scopes).toEqual(basic);
  expect(path('library_operation_get', 'review with destination (session filter)')).toMatchObject({
    operations: ['collection.get', 'library_operation.get'],
    scopes: progress,
  });
  expect(path('library_operation_outcomes', 'outcomes (presence filter or private Everything)')).toMatchObject({
    action: ['library_operation.get', 'library_entry:list', 'copy:list', 'progress_session:list'],
    also: [['library_operation.outcomes', 'library_entry:list', 'copy:list', 'progress_session:list']],
    scopes: progress,
  });
});

test('private copies need a Collection read for both source checks and a write only to create', () => {
  const read = 'agent_collections:read';
  const write = 'agent_collections:write';
  expect(path('collection_copy_preview', 'public selection').scopes).toEqual([read]);
  expect(path('collection_create', 'private copy of public selection').scopes).toEqual([read, write]);
  expect(path('collection_create', 'new list, plan or rule without private conditions').scopes).toEqual([write]);
});

test('saved rules need only their own families before member execution, and never geographic access', () => {
  const read = 'agent_collections:read';
  const write = 'agent_collections:write';
  const library = 'agent_library:read';
  const progress = 'agent_progress:read';
  expect(path('collection_create', 'saved rule with state or label').scopes).toEqual([library, write]);
  expect(path('collection_rule_get', 'saved rule with session').scopes).toEqual([progress, read]);
  expect(path('collection_rule_update', 'saved rule with holding').scopes).toEqual([library, read, write]);
  expect(path('collection_member_list', 'saved rule with presence')).toMatchObject({
    scopes: [library, progress, read],
    action: [
      'collection_member.list',
      'library_entry:read',
      'copy:read',
      'progress_session:read',
      'library_entry:list',
      'copy:list',
      'progress_session:list',
    ],
  });
  for (const name of ['collection_create', 'collection_rule_get', 'collection_rule_update', 'collection_member_list'])
    expect(path(name, 'geographic rule').missingAction).toBe('geo:read');
});

test('an unfiltered private population contributes its own permissions to reading choices and facet values', () => {
  for (const name of ['collection_list', 'collection_get']) {
    expect(path(name, 'ordinary descriptors').scopes).toEqual(['agent_collections:read']);
    expect(path(name, 'in-use State profiles').scopes).toEqual(['agent_library:read', 'agent_collections:read']);
  }
  for (const name of ['collection_member_list', 'subject_facets', 'reading_choices']) {
    const base = ['agent_collections:read', ...(name === 'collection_member_list' ? [] : ['agent_subjects:read'])];
    expect(path(name, 'private State list').scopes).toEqual(['agent_library:read', ...base]);
    expect(path(name, 'private Everything or owner population').scopes).toEqual([
      'agent_library:read',
      'agent_progress:read',
      ...base,
    ]);
  }
  expect(path('subject_search', 'Collection filter').scopes).toEqual(['agent_collections:read', 'agent_subjects:read']);
  const facts = report.scopes.find(({ scope }) => scope === 'agent_progress:read')!;
  expect(facts.extraActions).toContainEqual({
    operationId: 'subject.facets',
    scopes: ['agent_progress:read', 'agent_collections:read', 'agent_subjects:read'],
    actions: ['progress_session:list'],
  });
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
