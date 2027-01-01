/** This public client has no standing consent. One named approval covers one working session. */
export const PERSONAL_AGENT_CLIENT_ID = 'rezics-personal-agent';
export const PERSONAL_AGENT_NAME = 'REZICS Personal Agent';
export const PERSONAL_AGENT_LIFETIMES = Object.freeze(['once', 'session', 'day', 'extended'] as const);
export type PersonalAgentLifetime = (typeof PERSONAL_AGENT_LIFETIMES)[number];

export function isPersonalAgentLifetime(value: unknown): value is PersonalAgentLifetime {
  return PERSONAL_AGENT_LIFETIMES.some((choice) => choice === value);
}

export function personalAgentLifetimeSeconds(value: PersonalAgentLifetime): number {
  return { once: 300, session: 28_800, day: 86_400, extended: 90 * 86_400 }[value];
}
export const PERSONAL_AGENT_SCOPES = Object.freeze([
  'agent_memos:read',
  'agent_memos:create',
  'agent_memos:revise',
  'agent_notes:read',
  'agent_notes:create',
  'agent_notes:revise',
  'agent_tables:read',
  'agent_tables:create',
  'agent_tables:revise',
  'agent_library:read',
  'agent_library:write',
  'agent_labels:write',
  'agent_ratings:read',
  'agent_ratings:write',
  'agent_progress:read',
  'agent_progress:write',
  'agent_collections:read',
  'agent_collections:write',
  'agent_subjects:read',
  'agent_studio:read',
  'agent_studio:write',
  'agent_blog:read',
  'agent_blog:draft',
  'agent_blog:publish',
  'agent_blog:manage',
  'agent_community:read',
  'agent_community:write',
  'agent_chats:read',
  'agent_chats:write',
  'agent_feeds:read',
  'agent_feeds:write',
] as const);

export type PersonalAgentScope = (typeof PERSONAL_AGENT_SCOPES)[number];

export function isPersonalAgentScopeSet(value: unknown): value is PersonalAgentScope[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= PERSONAL_AGENT_SCOPES.length &&
    new Set(value).size === value.length &&
    value.every((scope) => PERSONAL_AGENT_SCOPES.includes(scope))
  );
}

// The same native action can change unrelated private data or even publish. Pin the
// allowed operations as well. A new route never inherits a host grant by action alone.
type Rule = { scopes: readonly PersonalAgentScope[]; actions: readonly string[] };
const operations = new Map<string, Rule>();
function allow(scope: PersonalAgentScope | PersonalAgentScope[], actions: string[], ...ids: string[]) {
  const rule = { scopes: Array.isArray(scope) ? scope : [scope], actions };
  for (const id of ids) {
    if (operations.has(id)) throw new Error('Duplicate personal agent operation ' + id);
    operations.set(id, rule);
  }
}

allow(
  'agent_memos:read',
  ['account:read'],
  'knowledge_memo.list',
  'knowledge_memo.search',
  'knowledge_memo.read',
  'knowledge_memo.history',
);
allow('agent_memos:create', ['account:update'], 'knowledge_memo.create');
allow('agent_memos:revise', ['account:update'], 'knowledge_memo.revise');
allow(
  'agent_notes:read',
  ['account:read'],
  'knowledge_notebook.owned_list',
  'knowledge_notebook.metadata',
  'knowledge_notebook.outline',
  'knowledge_notebook.search',
  'knowledge_notebook.structure_history',
  'knowledge_document.private_read',
  'knowledge_document.backlinks',
  'knowledge_document.history',
  'knowledge_document.compare',
  'knowledge_document.lifecycle',
);
allow(
  'agent_notes:create',
  ['account:update'],
  'knowledge_notebook.create',
  'knowledge_document.create',
  'knowledge_document.copy',
);
allow(
  'agent_notes:revise',
  ['account:update'],
  'knowledge_document.revise',
  'knowledge_notebook.rename',
  'knowledge_notebook.move_placement',
);
// A private research table can contain material from outside a notebook.
allow('agent_tables:read', ['account:read'], 'knowledge_table.list', 'knowledge_table.read');
allow('agent_tables:create', ['account:update'], 'knowledge_table.create');
allow('agent_tables:revise', ['account:update'], 'knowledge_table.revise');
allow('agent_chats:read', ['account:read'], 'conversation.list', 'conversation.draft');
allow('agent_chats:write', ['account:update'], 'conversation.create', 'conversation.append', 'conversation.replace');

allow(
  'agent_library:read',
  ['library_entry:read', 'library_entry:list', 'copy:list', 'copy:read'],
  'library_record.list',
  'library_entry.list',
  'library_entry.get',
  'library_entry_personal.get',
  'library_entry_state_history.list',
  'library_entry_state_history.review',
  'library_shelf.summary',
  'library_shelf.types',
  'library_label.list',
  'library_label.assignment_list',
  'library_label.consolidation_result',
  'copy.list',
  'copy.get',
);
allow(
  'agent_library:write',
  ['library_entry:update'],
  'library_entry.put',
  'library_entry_annotation.put',
  'library_entry_state_history.restore',
);
allow('agent_library:write', ['copy:create'], 'copy.create');
allow('agent_library:write', ['copy:update'], 'copy.update');
// Moving a selected assignment can expose both labels. Deleting or restoring an
// entire label has a different scope of effect and is never part of a pairing.
allow(
  'agent_labels:write',
  ['library_entry:update'],
  'library_label.create',
  'library_label.rename',
  'library_label.assign',
  'library_label.unassign',
  'library_label.assignment_restore',
);
allow(
  ['agent_library:read', 'agent_labels:write'],
  ['library_entry:read', 'library_entry:update'],
  'library_label.consolidation_review',
  'library_label.consolidation_confirm',
  'library_label.consolidation_apply',
  'library_label.consolidation_retry',
  'library_label.consolidation_cancel',
);

// Shared questions can count even a private answer in an aggregate. Reserve
// mutation authority for the owner's strictly personal criteria and answers.
allow('agent_ratings:read', ['rating:vote'], 'rating.personal_directory');
allow('agent_ratings:read', ['rating:vote', 'subject:read'], 'rating.personal_questions', 'rating.personal_answers');
allow('agent_ratings:read', ['rating:vote', 'subject:read', 'realm:read'], 'rating.own_votes_page', 'rating.vote_get');
allow('agent_ratings:write', ['rating:vote'], 'rating.personal_question_create', 'rating.personal_question_lifecycle');
allow('agent_ratings:write', ['rating:vote', 'subject:read'], 'rating.personal_answer_set');
allow('agent_subjects:read', ['subject:read'], 'rating.figure_get');
allow('agent_subjects:read', ['definitions:read'], 'rating.question_list', 'rating.question_get');
allow(
  'agent_subjects:read',
  ['subject:read', 'definitions:read'],
  'rating.populations_get',
  'rating.aggregate_get',
);
allow(
  ['agent_library:read', 'agent_progress:read'],
  ['library_entry:list', 'progress_session:list'],
  'library_continue.list',
  'library_completion.list',
);
allow(
  'agent_progress:read',
  ['progress_session:read', 'progress_session:list'],
  'progress_session.list',
  'progress_session.discovery',
  'progress_session.read',
  'progress_session.units',
  'progress_session.changes',
  'progress_session.episodes',
  'progress_session_journal.read',
  'hosted_reading.get',
  'hosted_reading.list',
  'hosted_reading.metadata',
  'library_diary.list',
  'library_diary.cancel',
  'library_reading_day.list',
  'library_reading_insights.overview',
  'library_reading_insights.assessments',
  'library_reading_insights.profiles',
  'library_reading_insights.report',
  'library_consumption.summary',
  'library_consumption.reported_year',
  'reading_feedback.get',
);
allow(
  'agent_progress:read',
  ['post:read'],
  'hosted_catalogue.get',
  'hosted_catalogue.resolve_metadata',
  'hosted_catalogue.for_subject',
  'hosted_catalogue.children',
  'hosted_catalogue.navigate',
  'hosted_catalogue.occurrence_languages',
  'hosted_catalogue.occurrence_body',
);
allow(
  'agent_progress:read',
  ['progress_session:list'],
  'passage_bookmarks.directory',
  'passage_bookmarks.list',
  'library_yearly_goal.read',
);
allow('agent_progress:write', ['progress_session:create'], 'progress_session.create');
allow(
  'agent_progress:write',
  ['progress_session:update'],
  'progress_session.record',
  'progress_session.record_episodes',
  'progress_session.complete',
  'progress_session.reopen',
  'progress_session.abandon',
  'progress_session_journal.update',
  'hosted_reading.save',
  'passage_bookmarks.save',
  'library_yearly_goal.update',
  'reading_feedback.put',
  'library_reading_day.update',
);

allow(
  'agent_collections:read',
  ['collection:read'],
  'collection.list',
  'collection.get',
  'collection_member.list',
  'collection_designation.get',
  'collection_member.shared_context_get',
  'subject_collection.list',
);
// Native private ownerManagement reads require both actions even for a read-only review.
allow('agent_collections:read', ['collection:read', 'collection:update'], 'collection_member.shared_get');
allow(
  'agent_collections:read',
  ['collection:update'],
  'collection_rule.get',
  'collection_publication.get',
  'collection.structure_history_list',
  'collection.structure_history_compare',
  'collection.metadata_history_list',
  'collection.metadata_history_change',
);
allow('agent_collections:read', ['collection:create'], 'collection.plan_preview');
// The preview checks creation authority and reads only the selected public source placements.
allow('agent_collections:read', ['collection:create', 'collection:read'], 'collection.copy_preview');
allow(
  ['agent_library:read', 'agent_collections:read'],
  ['library_entry:list', 'copy:list', 'collection:read', 'collection:update'],
  'library_operation.get',
  'library_operation.outcomes',
);
// Collection editing never authorizes a public endorsement on behalf of an issuer.
allow('agent_collections:write', ['collection:create'], 'collection.create');
allow(
  'agent_collections:write',
  ['collection:update'],
  'collection.update',
  'collection_rule.update',
  'collection_member.create',
  'collection_member.update',
  'collection_member.move',
  'collection_member.transfer',
);

allow(
  'agent_subjects:read',
  ['subject:read'],
  'subject.get',
  'subject.relations',
  'subject.links',
  'subject.previews',
  'subject.counts',
  'subject.search',
  'subject.search_about',
  'subject.suggest',
  'subject.facets',
  'subject.members',
  'subject.graph',
  'subject.chapter_kinds',
  'subject.game_genres',
  'subject.chapter_facets',
  'subject.search_chapters',
  'subject.lookup_isbn',
  'subject.list_candidates',
  'subject.list_revisions',
  'subject.read_revision',
  'subject.list_source_updates',
  'reading_signals.summary',
  'knowledge_document.discover',
  'knowledge_document.public_read',
  'conversation.read',
  'conversation.subject',
  'benchmark.read',
);
// The directory discloses active labels. Retained Contexts require a separate restore action.
allow('agent_subjects:read', ['context:read'], 'context.list');
allow(
  'agent_subjects:read',
  ['definitions:read'],
  'definition_types.list',
  'definition_types.read',
  'definition_types.read_frame',
  'definitions.read',
  'definitions.read_active',
  'definitions.read_release',
);
// The stored opening selects the authority. Even the owner inventory rechecks the private
// opening. In a manuscript the owner guard requires both checks on reads and commands.
const manuscriptOwner = ['manuscript:read', 'manuscript:revise'];
const catalogueOwner = [...manuscriptOwner, 'post:revise', 'post:read', 'thread:read', 'realm:read'];
allow(
  'agent_studio:read',
  ['account:read', ...catalogueOwner],
  'own_hosted_catalogues.list',
  'own_hosted_catalogues.get',
);
allow(
  'agent_studio:read',
  manuscriptOwner,
  'manuscript.get_document',
  'manuscript.list_documents',
  'manuscript.list_revisions',
  'manuscript.get_discovery',
);
allow('agent_studio:read', ['manuscript:edit_title'], 'manuscript.get_title');
allow('agent_studio:read', ['manuscript:reorder_chapters'], 'manuscript.get_order');
allow(
  'agent_studio:read',
  catalogueOwner,
  'hosted_catalogue.history',
  'hosted_catalogue.outline',
  'hosted_catalogue.chapter_window',
  // Progress can persist stage expiry. Only comparison is a release read.
  'hosted_catalogue.prepare_release_comparison',
);
allow('agent_studio:write', manuscriptOwner, 'manuscript.create_document', 'manuscript.revise_document');
allow('agent_studio:write', ['manuscript:edit_title'], 'manuscript.edit_title');
allow('agent_studio:write', ['manuscript:reorder_chapters'], 'manuscript.reorder_chapters');
allow(
  'agent_studio:write',
  catalogueOwner,
  'hosted_catalogue.insert_draft_point',
  'hosted_catalogue.move_draft_point',
  'hosted_catalogue.update_draft_point',
);

allow(
  'agent_community:read',
  ['account:read'],
  'notifications.list',
  'notifications.count',
  'notifications.read_notice',
  'watch.list',
  'publication_place.get_watch',
  'thread.read_frontier',
  'thread.read_frontiers',
  'thread.reading_position',
  'thread.reading_positions',
);
allow('agent_community:read', ['follow:list', 'follow:read'], 'follow.list', 'follow.get', 'follow.records');
allow('agent_community:read', ['account:read_public_identity'], 'account.read_public_identity');
// Reopening a protected Post rechecks its containing Thread, board and Realm under the same reader.
const discussionReader = ['realm:read', 'board:read', 'thread:read', 'post:read'];
allow(
  'agent_community:read',
  discussionReader,
  'author_threads.list',
  'author_posts.list',
  'publication_place.threads',
  'publication_place.search_discussions',
  'thread.get',
  'thread.reading_page',
  'thread.reply_tail',
  'post.list',
  'post.get',
  'post.locate',
  'post.revision',
  'post.history',
);
// These selections join discussions to catalogue evidence. Private classifications stay separate.
allow(
  ['agent_subjects:read', 'agent_community:read'],
  ['subject:read', ...discussionReader],
  'subject_community.list',
  'subject_community.search_discussions',
  'realm.public_discussion_classifications',
  'realm.public_discussion_search',
);
allow('agent_community:read', ['realm:read'], 'realm.home');
allow('agent_community:read', ['thread:watch'], 'thread.watch_state');
allow(
  'agent_community:write',
  ['account:update'],
  'publication_place.set_watch',
  'thread.set_read_frontier',
  'thread.set_reading_position',
);
allow('agent_community:write', ['thread:watch'], 'thread.watch', 'thread.unwatch');
allow('agent_community:write', ['follow:create'], 'follow.put');
allow('agent_community:write', ['follow:delete'], 'follow.delete');
// The bulk frontier also covers older notifications outside the selected page.
allow('agent_community:write', ['account:read'], 'notifications.mark_one_seen');

// Both Page endpoints multiplex operations. Keep the reviewed Blog markers only on
// their matching operation so the Kernel can check the exact selector before replay.
allow('agent_blog:read', ['account:read', 'agent_blog:read', 'page:read'], 'page.read');
allow('agent_blog:draft', ['account:update', 'agent_blog:draft'], 'page.change');

export function personalAgentPageQueryAllowed(scopes: readonly string[], op: string): boolean {
  return (
    scopes.includes('agent_blog:read') &&
    ['page', 'mine', 'manage', 'articles', 'draft', 'revisions', 'entries', 'entry'].includes(op)
  );
}

export function personalAgentPageCommandAllowed(scopes: readonly string[], op: string): boolean {
  if (!scopes.includes('agent_blog:draft')) return false;
  switch (op) {
    case 'createArticle':
    case 'saveArticle':
      return true;
    case 'publish':
    case 'withdraw':
    case 'cancelSchedule':
      return scopes.includes('agent_blog:publish');
    case 'createPage':
    case 'updatePage':
    case 'setTheme':
    case 'setFields':
      return scopes.includes('agent_blog:manage');
    default:
      return false;
  }
}

allow('agent_feeds:read', ['account:read'], 'account.read_preferences');
allow(['agent_feeds:read', 'agent_feeds:write'], ['account:update'], 'account.set_preferences');
allow(
  'agent_feeds:read',
  ['feed_item:list', 'follow:list', 'library_entry:list', 'progress_session:list', 'subject:search'],
  'feed_item.list',
);

export function personalAgentAllows(scopes: readonly string[], operation: string) {
  return (
    operation === 'openapi.read' || operations.get(operation)?.scopes.every((scope) => scopes.includes(scope)) === true
  );
}

// Only Kernel's mounted ID selects actions. The catalogue also needs the original
// capabilities to filter other operations with the same action.
export function personalAgentActions(scopes: readonly string[], operation: string): string[] | undefined {
  if (!isPersonalAgentScopeSet(scopes) || !personalAgentAllows(scopes, operation)) return;
  if (operation === 'openapi.read') {
    const actions = new Set(['openapi:read', ...scopes]);
    for (const [id, rule] of operations)
      if (personalAgentAllows(scopes, id)) for (const action of rule.actions) actions.add(action);
    return [...actions].sort();
  }
  const actions = new Set(operations.get(operation)!.actions);
  if (operation === 'page.change') {
    for (const grant of ['agent_blog:publish', 'agent_blog:manage'] as const) {
      if (scopes.includes(grant)) actions.add(grant);
    }
  }
  // Optional source filters and edit advice are also bounded by explicit approvals.
  if (
    scopes.includes('agent_subjects:read') &&
    ((operation.startsWith('knowledge_') && !operation.startsWith('knowledge_table.')) ||
      [
        'library_entry.get',
        'library_entry.put',
        'library_entry_state_history.review',
        'library_entry_state_history.restore',
        'library_label.assignment_list',
        'library_label.assign',
        'library_label.assignment_restore',
        'library_label.consolidation_review',
        'library_label.consolidation_confirm',
        'library_label.consolidation_apply',
        'library_label.consolidation_retry',
        'library_label.consolidation_cancel',
        'library_label.consolidation_result',
      ].includes(operation))
  )
    actions.add('subject:read');
  if (
    (operation === 'collection.get' || operation === 'collection.list' || operation === 'collection_member.list') &&
    scopes.includes('agent_collections:write')
  )
    actions.add('collection:update');
  if (operation === 'account.read_preferences' && scopes.includes('agent_feeds:write')) actions.add('account:update');
  if (
    (operation.startsWith('progress_session.') ||
      operation === 'library_reading_day.list' ||
      operation === 'library_yearly_goal.read') &&
    scopes.includes('agent_progress:write')
  )
    actions.add('progress_session:update');
  if (operation.startsWith('copy.') && scopes.includes('agent_library:write')) actions.add('copy:update');
  // A catalogue grant alone must not make a protected community visible.
  if (
    scopes.includes('agent_community:read') &&
    ['rating.question_list', 'rating.question_get', 'rating.populations_get', 'rating.aggregate_get'].includes(operation)
  )
    actions.add('realm:read');
  // Realm filters recheck the discussion through its Post, Thread, board and Realm.
  if (
    scopes.includes('agent_community:read') &&
    ['subject.search', 'subject.facets', 'subject.suggest'].includes(operation)
  )
    for (const action of discussionReader) actions.add(action);
  // Both score readers need the session history. The native vote action on these
  // reads is never a grant for the distinct shared vote commands.
  if (
    (operation === 'library_entry.list' || operation === 'library_reading_insights.report') &&
    scopes.includes('agent_progress:read') &&
    scopes.includes('agent_ratings:read')
  )
    actions.add('rating:vote');
  // Managed Subject reads, Everything and the private reading marker need a separate Collection read.
  // Saving a private copy also rechecks its public source. Other lists can be created without this read.
  if (
    scopes.includes('agent_collections:read') &&
    [
      'library_record.list',
      'collection.create',
      'collection_member.update',
      'subject.get',
      'subject.members',
      'subject.search',
      'subject.suggest',
      'subject.facets',
    ].includes(operation)
  )
    actions.add('collection:read');
  if ((operation === 'subject.search' || operation === 'subject.facets') && scopes.includes('agent_library:read'))
    actions.add('library_entry:list');
  // Generated State descriptors reflect the owner's in-use Library profiles.
  if ((operation === 'collection.list' || operation === 'collection.get') && scopes.includes('agent_library:read'))
    actions.add('library_entry:list');
  // A stored rule checks each private family on create, review, replacement and execution.
  // Reading members also checks the lists used to compute the page.
  if (
    ['collection.create', 'collection_rule.get', 'collection_rule.update', 'collection_member.list'].includes(operation)
  ) {
    if (scopes.includes('agent_library:read')) {
      actions.add('library_entry:read');
      actions.add('copy:read');
    }
    if (scopes.includes('agent_progress:read')) actions.add('progress_session:read');
  }
  // Facets and prefix membership may use a private Collection population.
  // Direct Subject search still excludes private dynamic lists.
  if ((operation === 'subject.facets' || operation === 'subject.suggest') && scopes.includes('agent_collections:read')) {
    if (scopes.includes('agent_library:read')) {
      actions.add('library_entry:list');
      actions.add('copy:list');
    }
    if (scopes.includes('agent_progress:read')) actions.add('progress_session:list');
  }
  // Owner filters and report cohorts can consult independent lists. Neither implies permission to read scores.
  if (operation === 'collection_member.list' || operation === 'library_reading_insights.report') {
    if (scopes.includes('agent_library:read')) {
      actions.add('library_entry:list');
      actions.add('copy:list');
    }
  }
  // Ordered shelves, FULL assignments by label, Everything and stored session filters disclose progress.
  // A guarded first reading checks the same history on start, completion and journal save.
  if (
    scopes.includes('agent_progress:read') &&
    [
      'collection_member.list',
      'library_record.list',
      'library_entry.list',
      'library_label.assignment_list',
      'library_operation.get',
      'library_operation.outcomes',
      'progress_session.create',
      'progress_session.complete',
      'progress_session_journal.update',
    ].includes(operation)
  )
    actions.add('progress_session:list');
  // An occurrence language page can select a private structure as well as a released chapter.
  if (operation === 'hosted_catalogue.occurrence_languages' && scopes.includes('agent_studio:read'))
    for (const action of catalogueOwner) actions.add(action);
  return [...actions].sort();
}
