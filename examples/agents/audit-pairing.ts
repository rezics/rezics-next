import {
  PERSONAL_AGENT_SCOPES,
  personalAgentActions,
  personalAgentAllows,
  type PersonalAgentScope,
} from '@rezics/client/personal-agent';

export type Scopes = readonly PersonalAgentScope[];
type ActionCheck = [operationId: string, action: string, ...more: string[]];
type Branch = {
  selection: string;
  operations: string[];
  action?: ActionCheck;
  also?: ActionCheck[];
};
type Operation = { operationId: string; action?: string | undefined; requiredActions?: string[] | undefined };
type Grant = {
  scopes: PersonalAgentScope[];
  anyActiveGrant?: true;
  missing?: string[];
  extraActions?: { scopes: PersonalAgentScope[]; actions: string[] }[];
};
type Path = Branch & {
  scopes?: PersonalAgentScope[];
  unresolved?: string[];
  outside?: string[];
  missingAction?: string;
  withheldByHost?: true;
};

// A link set is a union of possible calls. Split alternatives and optional steps at the input
// boundary (including supporting reads) before consulting Auth. Each row is one conjunction.
const branch = (selection: string, ...operations: string[]): Branch => ({ selection, operations });
const presence = ['library_entry:list', 'copy:list', 'progress_session:list'] as const;
const everything = (selection: string, ...operations: string[]): Branch => ({
  selection,
  operations,
  action: ['library_record.list', 'collection:read', ...presence],
});

// Repeated requests to the same operation can use one grant path.
function singleSelection(name: string) {
  switch (name) {
    case 'follow_target':
      return 'current handle or author ID followed by handle';
    case 'subject_contexts':
      return 'active editorial Contexts';
    case 'knowledge_tables':
      return 'table summaries';
    case 'knowledge_table':
      return 'table fields including stored references';
    case 'knowledge_table_prepare_create':
    case 'knowledge_table_create':
    case 'knowledge_table_prepare_revision':
    case 'knowledge_table_revise':
      return 'cited records with current notes and optional earlier saves';
    default:
      return 'host links';
  }
}

// A route's primary action alone cannot reopen a protected Post in its containing Realm.
const discussionAction = (operation: string, ...extra: string[]): ActionCheck => [
  operation,
  'board:read',
  'realm:read',
  'thread:read',
  'post:read',
  ...extra,
];
function discussion(selection: string, operation: string, ...extra: string[]): Branch {
  return { ...branch(selection, operation), action: discussionAction(operation, ...extra) };
}

// The source can disclose personal facts even when the caller supplied no filter.
function privateMembership(operation: string, links: string[]): Branch[] {
  return [
    { ...branch('private State list', ...links), action: [operation, 'collection:read', 'library_entry:list'] },
    {
      ...branch('private Everything or owner population', ...links),
      action: [operation, 'collection:read', ...presence],
    },
  ];
}

// Saved predicates require point reads. Executing them also checks the corresponding lists.
function savedRule(operation: string, links: string[]): Branch[] {
  const condition = (selection: string, family: string, ...more: string[]): Branch => {
    const families = [family, ...more];
    const lists = operation === 'collection_member.list' ? families.map((name) => name + ':list') : [];
    return {
      ...branch('saved rule with ' + selection, ...links),
      action: [operation, family + ':read', ...more.map((name) => name + ':read'), ...lists],
    };
  };
  return [
    condition('state or label', 'library_entry'),
    condition('holding', 'copy'),
    condition('session', 'progress_session'),
    condition('presence', 'library_entry', 'copy', 'progress_session'),
    { ...branch('geographic rule', ...links), action: [operation, 'geo:read'] },
  ];
}

// The stored filter still governs disclosure on the initial status read and every outcome page.
function operationReview(selection: string, ...operations: string[]): Branch[] {
  const filtered = (condition: string, action: string, ...more: string[]): Branch => {
    const check = (operation: string): ActionCheck => [operation, action, ...more];
    return {
      ...branch(selection + ' (' + condition + ')', ...operations),
      action: check('library_operation.get'),
      ...(operations.includes('library_operation.outcomes') && { also: [check('library_operation.outcomes')] }),
    };
  };
  return [
    branch(selection, ...operations),
    filtered('holding filter', 'copy:list'),
    filtered('session filter', 'progress_session:list'),
    filtered('presence filter or private Everything', ...presence),
  ];
}

function reading() {
  const identity = ['subject.get', 'subject.relations', 'reading_signals.summary'];
  const facts = ['library_record.list', 'copy.list', 'progress_session.discovery', 'progress_session.list'];
  const books = [...identity, ...facts];
  const sources = {
    catalogue: 'subject.search',
    collection: 'collection_member.list',
    'series / editions': 'subject.links',
    stalled: 'library_continue.list',
  };
  return [
    ...Object.entries(sources).flatMap(([kind, operation]) => [
      branch(kind, ...identity, operation),
      branch(kind + ' with includeLibrary', ...books, operation),
    ]),
    ...privateMembership('collection_member.list', [...identity, 'collection_member.list']),
    everything('shelf / owned / planned', ...books),
    branch('next', ...books, 'collection.list', 'collection_member.list'),
    branch('continuations', ...books, 'subject.links'),
  ];
}

function recipes() {
  const books = [
    'library_record.list',
    'progress_session.discovery',
    'progress_session.list',
    'copy.list',
    'subject.get',
    'subject.relations',
    'reading_signals.summary',
  ];
  return [
    branch('following', 'feed_item.list'),
    branch('following with saved filters', 'feed_item.list', 'account.read_preferences'),
    branch('collection_additions', 'collection.structure_history_list'),
    branch(
      'collection_additions with current titles',
      'collection.structure_history_list',
      'collection_member.shared_get',
    ),
    branch('read_next', ...books, 'subject.links', 'collection.list'),
    branch('read_next with new completions', ...books, 'subject.links', 'collection.list', 'library_completion.list'),
    everything('curate shelf / owned / planned', ...books, 'collection.get'),
    branch('curate stalled', ...books, 'collection.get', 'library_continue.list'),
  ];
}

function reportPages(): Branch[] {
  const operation = 'library_reading_insights.report';
  const page = (selection: string, ...extra: string[]): Branch => ({
    ...branch(selection, operation),
    action: [operation, 'progress_session:list', ...extra],
  });
  return [
    page('read or abandoned'),
    page('compare scores', 'rating:vote'),
    page('planned', 'library_entry:list'),
    page('planned with score comparison', 'library_entry:list', 'rating:vote'),
    page('owned', 'copy:list'),
    page('owned with score comparison', 'copy:list', 'rating:vote'),
  ];
}

// A consolidation may read the retained plan before the mutation. Each of the
// two calls must be able to check the original Subject, even on a later retry.
function labelSubjects(links: string[]): Branch[] {
  const [action, ...also] = links
    .filter((id) => id !== 'library_label.list')
    .map((id): ActionCheck => [id, 'subject:read']);
  if (!action) throw new Error('Review the selected label operations');
  return [
    branch('public Subject', ...links),
    { ...branch('nonpublic Subject', ...links), action, ...(also.length && { also }) },
  ];
}

function branches(name: string, links: string[], pairedLinks?: string[]): Branch[] | undefined {
  switch (name) {
    case 'blog_release':
      return [
        { ...branch('release a selected article', 'page.change'), action: ['page.change', 'agent_blog:publish'] },
      ];
    case 'page_configure':
      return [
        { ...branch('Page setup, settings, theme or fields', 'page.change'), action: ['page.change', 'agent_blog:manage'] },
      ];
    case 'reading_choices':
      return reading();
    case 'reading_report':
      return reportPages();
    case 'rating_questions':
    case 'rating_question':
    case 'rating_populations':
    case 'rating_aggregate':
      return [
        branch('public evidence', ...links),
        { ...branch('protected Realm', ...links), action: [links[0]!, 'realm:read'] },
      ];
    case 'rule_preview':
      return recipes();
    case 'changes_check':
      return [
        branch('collection', 'collection.structure_history_list'),
        branch('library', 'library_entry_state_history.list'),
        branch('completions', 'library_completion.list'),
        branch('progress', 'progress_session.read', 'progress_session.changes'),
        branch('subject', 'subject.list_revisions'),
        branch('related_books', 'subject.get', 'subject.links', 'subject.relations'),
        branch('publication', 'hosted_catalogue.get'),
        branch('publication with chapter', 'hosted_catalogue.get', 'hosted_catalogue.resolve_metadata'),
        branch('manuscript', 'manuscript.list_revisions'),
        branch('knowledge', 'knowledge_document.history', 'knowledge_document.compare'),
        branch('memo_reference', 'knowledge_memo.search'),
      ];
    case 'knowledge_reference':
    case 'knowledge_prepare_repair':
      return [
        branch('private target', ...links.filter((id) => id !== 'knowledge_document.public_read')),
        branch('public target', ...links),
      ];
    case 'library_books':
      return [branch('with subjectId', ...links), everything('without subjectId', ...links)];
    case 'library_book_candidates':
      return [everything('Everything', ...links)];
    case 'library_read_next_add':
      return [
        branch('existing queue', ...links.filter((id) => id !== 'collection.create')),
        branch('new queue', ...links),
      ];
    case 'library_progress_transition':
      return links.filter((id) => id !== 'progress_session.read').map((id) => branch(id, id, 'progress_session.read'));
    case 'library_reading_finish': {
      const complete = ['progress_session.read', 'progress_session.complete'];
      return [false, true].flatMap((create) => {
        const label = create ? 'new session' : 'existing session';
        const operations = create ? [...complete, 'progress_session.create'] : complete;
        return [
          branch(label, ...operations),
          branch(
            label + ' with journal',
            ...operations,
            'progress_session_journal.read',
            'progress_session_journal.update',
          ),
        ];
      });
    }
    case 'library_operation_get':
      return [
        ...operationReview('status', 'library_operation.get'),
        ...operationReview('review with destination', ...links),
      ];
    case 'library_operation_outcomes':
      return operationReview('outcomes', ...links);
    case 'library_hosted_bookmarks':
      return [branch('directory', 'passage_bookmarks.directory'), branch('edition', 'passage_bookmarks.list')];
    case 'library_hosted_bookmark_preview':
      return [
        branch('check block and existing bookmarks', ...links),
        {
          ...branch('prepare bookmark save', ...links),
          action: ['passage_bookmarks.save', 'progress_session:update'],
        },
      ];
    case 'library_yearly_goal':
      // A command preview checks viewer.actions on GET and the host's PUT grant. It sends only GET.
      return [
        branch('read target', 'library_yearly_goal.read'),
        {
          ...branch('prepare target change', 'library_yearly_goal.read'),
          action: ['library_yearly_goal.read', 'progress_session:update'],
          also: [['library_yearly_goal.update', 'progress_session:update']],
        },
      ];
    case 'library_entry_get':
      return [
        branch('status or public label', ...links),
        { ...branch('FULL with a nonpublic Subject label', ...links), action: ['library_entry.get', 'subject:read'] },
      ];
    case 'library_entry_put':
      return [
        branch('public Subject', ...links),
        { ...branch('nonpublic Subject', ...links), action: ['library_entry.put', 'subject:read'] },
      ];
    case 'library_entry_history_review':
    case 'library_entry_restore_preview':
    case 'library_entry_restore': {
      // The selected prior state and a fresh restore each recheck the current Subject profile.
      // A status can be private on a public Subject. Its audience is a separate host decision.
      const restricted = branch('nonpublic Subject', ...links);
      restricted.action = ['library_entry_state_history.review', 'subject:read'];
      if (name === 'library_entry_restore') restricted.also = [['library_entry_state_history.restore', 'subject:read']];
      return [branch('public Subject', ...links), restricted];
    }
    case 'library_entry_ordered':
      return [
        {
          ...branch('date, priority or title', ...links),
          action: ['library_entry.list', 'progress_session:list'],
        },
        {
          ...branch('personalScore', ...links),
          action: ['library_entry.list', 'progress_session:list', 'rating:vote'],
        },
      ];
    case 'library_label_assignments':
      return [
        branch('BASIC or by Subject', ...links),
        { ...branch('by nonpublic Subject', ...links), action: ['library_label.assignment_list', 'subject:read'] },
        {
          ...branch('FULL by label', ...links),
          action: ['library_label.assignment_list', 'library_entry:list', 'progress_session:list'],
        },
      ];
    case 'library_label_proposal':
    case 'library_label_assign':
    case 'library_label_assignment_restore':
    case 'library_label_consolidation_review':
    case 'library_label_consolidation_confirm':
    case 'library_label_consolidation_result':
    case 'library_label_consolidation_apply':
    case 'library_label_consolidation_retry':
    case 'library_label_consolidation_cancel':
      return labelSubjects(links);
    case 'collection_member_reading':
      return [
        { ...branch('private reading marker', ...links), action: ['collection_member.update', 'collection:read'] },
      ];
    case 'collection_copy_preview':
      return [{ ...branch('public selection', ...links), action: ['collection.copy_preview', 'collection:read'] }];
    case 'collection_create':
      return [
        branch('new list, plan or rule without private conditions', ...links),
        { ...branch('private copy of public selection', ...links), action: ['collection.create', 'collection:read'] },
        ...savedRule('collection.create', links),
      ];
    case 'collection_rule_get':
      return [branch('no private conditions', ...links), ...savedRule('collection_rule.get', links)];
    case 'collection_rule_update':
      return [branch('no private conditions', ...links), ...savedRule('collection_rule.update', links)];
    case 'collection_list':
    case 'collection_get':
      return [
        branch('ordinary descriptors', ...links),
        {
          ...branch('in-use State profiles', ...links),
          action: [name === 'collection_list' ? 'collection.list' : 'collection.get', 'library_entry:list'],
        },
      ];
    case 'collection_member_list': {
      const filter = (selection: string, action: string, ...more: string[]): Branch => ({
        ...branch(selection, ...links),
        action: ['collection_member.list', action, ...more],
      });
      return [
        branch('curated or released list without private filters', ...links),
        filter('state or label', 'library_entry:list'),
        filter('holding', 'copy:list'),
        filter('session', 'progress_session:list'),
        filter('presence', ...presence),
        ...privateMembership('collection_member.list', links),
        ...savedRule('collection_member.list', links),
      ];
    }
    case 'studio_placement':
    case 'studio_languages': {
      const read =
        name === 'studio_placement' ? 'hosted_catalogue.resolve_metadata' : 'hosted_catalogue.occurrence_languages';
      return [
        branch('publication', read),
        {
          ...branch('private manuscript structure', read),
          action: [read, 'manuscript:read', 'manuscript:revise'],
        },
        { ...branch('private Post structure', read), action: [read, 'post:revise'] },
      ];
    }
    case 'library_operation_preview':
    case 'library_operation_repreview':
    case 'library_operation_confirm':
      return [
        branch('no collection destination', ...links.filter((id) => id !== 'collection.get')),
        branch('collection destination', ...links),
      ];
    case 'subject_inspect':
      return [
        branch('preview', 'subject.get'),
        branch('relation', ...links),
        {
          ...branch('private Collection with Library topic', 'subject.get'),
          action: ['subject.get', 'collection:read'],
        },
      ];
    case 'subject_members':
      return [
        branch('catalogue', ...links),
        {
          ...branch('private Collection with Library topic', ...links),
          action: ['subject.members', 'collection:read'],
        },
      ];
    case 'subject_search':
      return [
        branch('catalogue', ...links),
        {
          ...branch('private owner filter with Library topic', ...links),
          action: ['subject.search', 'library_entry:list'],
        },
        { ...branch('Collection filter', ...links), action: ['subject.search', 'collection:read'] },
      ];
    case 'subject_facets':
      return [
        branch('catalogue', ...links),
        { ...branch('Collection filter', ...links), action: ['subject.facets', 'collection:read'] },
        ...privateMembership('subject.facets', links),
      ];
    case 'subject_candidates':
    case 'subject_terms_review':
    case 'subject_proposal_review':
      // Review tools can omit editorial advice and still return the underlying evidence.
      if (pairedLinks?.length && pairedLinks.length < links.length)
        return [branch('available evidence', ...pairedLinks), branch('full editorial advice', ...links)];
      return;
    case 'subject_proposal_status':
      return [branch('revision', 'subject.read_revision'), branch('current evidence', ...links)];
    case 'author_discussions':
      return [discussion('opening', 'author_threads.list'), discussion('reply', 'author_posts.list')];
    case 'subject_discussions':
      return [discussion('discussion or question', 'subject_community.list', 'subject:read')];
    case 'subject_discussion_search':
      return [discussion('discussion or question', 'subject_community.search_discussions', 'subject:read')];
    case 'realm_discussions':
      return [
        discussion('public directory', 'realm.public_discussion_classifications', 'subject:read'),
        branch('private directory', 'realm.discussion_classifications'),
      ];
    case 'realm_discussion_search':
      return [
        discussion('public directory', 'realm.public_discussion_search', 'subject:read'),
        branch('private directory', 'realm.discussion_search'),
      ];
    case 'discussion_read':
      return [discussion('current Thread', 'thread.reading_page')];
    case 'discussion_post':
      return [
        {
          ...branch('locate and reopen the Post', 'post.locate', 'thread.reading_page'),
          action: discussionAction('post.locate'),
          also: [discussionAction('thread.reading_page')],
        },
      ];
    case 'discussion_destination':
      return [branch('Global or Realm rules', 'realm.home'), branch('Realm opening form', ...links)];
    case 'discussion_prepare': {
      const reply = ['post.locate', 'thread.reading_page'];
      return [
        // Global has no opening form request. Access to the tool still needs one eligible read.
        branch('Global opening', 'realm.home'),
        branch('Global reply', ...reply),
        branch('Realm reply', 'realm.home', ...reply),
        branch('Realm opening', 'realm.home', 'realm.discussion_form'),
      ];
    }
    case 'collection_designation_get':
    case 'collection_designation_put':
    case 'library_hosted_chapters':
    case 'library_reading_summary':
    case 'follow_set':
    case 'page_follow':
    case 'thread_watch_set':
      return links.map((id) => branch(id, id));
    default:
      return;
  }
}

// Auth currently requires a conjunction for each exact operation. Omit one scope at a time,
// then check sufficiency. A future disjunctive grant must not silently become an empty grant.
function minimum(allows: (scopes: Scopes) => boolean) {
  if (!allows(PERSONAL_AGENT_SCOPES)) return null;
  const required = PERSONAL_AGENT_SCOPES.filter(
    (scope) => !allows(PERSONAL_AGENT_SCOPES.filter((candidate) => candidate !== scope)),
  );
  if (!allows(required)) throw new Error('Review alternatives in the personal agent contract.');
  return required;
}

export function operationGrant({ operationId, action, requiredActions }: Operation): Grant | null {
  const scopes = minimum((grant) => personalAgentAllows(grant, operationId));
  if (!scopes) return null;
  // openapi.read is available to any valid pairing. The catalogue reflects that pairing's own actions.
  if (!scopes.length) return { scopes, anyActiveGrant: true };
  const permitted = (grant: Scopes) => personalAgentActions(grant, operationId) ?? [];
  const actions = permitted(scopes);
  const missing = [...(action ? [action] : []), ...(requiredActions ?? [])].filter((id) => !actions.includes(id));
  // Private facets, for example, can require two more scopes on top of the base read.
  // Find the full conjunction per action without enumerating the power set of grants.
  const groups = new Map<string, { scopes: PersonalAgentScope[]; actions: string[] }>();
  for (const actionId of permitted(PERSONAL_AGENT_SCOPES)) {
    if (actions.includes(actionId)) continue;
    const needed = minimum((grant) => permitted(grant).includes(actionId));
    if (!needed) throw new Error('Unresolved optional action ' + actionId);
    const key = needed.join(' ');
    const group = groups.get(key) ?? { scopes: needed, actions: [] };
    group.actions.push(actionId);
    groups.set(key, group);
  }
  const extraActions = [...groups.values()];
  return {
    scopes,
    ...(missing.length && { missing }),
    ...(extraActions.length && { extraActions }),
  };
}

export function toolPairing(
  name: string,
  links: string[],
  grants: Map<string, Grant | null>,
  visible: (scopes: Scopes) => boolean,
  pairedLinks?: string[],
) {
  const selections = branches(name, links, pairedLinks);
  const plans = selections ?? [branch(singleSelection(name), ...links)];
  const covered = new Set(plans.flatMap((row) => row.operations));
  if (covered.size !== links.length || links.some((id) => !covered.has(id)))
    return { status: 'review', paths: [], reason: 'Branch links changed' };

  const paths = plans.map((plan): Path => {
    const { operations, action, also } = plan;
    const checks = [...(action ? [action] : []), ...(also ?? [])];
    // A check against a different operation is a prerequisite, never a reverse link to a request.
    const requiredIds = [...new Set([...operations, ...checks.map(([id]) => id)])];
    const unresolved = requiredIds.filter((id) => !grants.has(id) || grants.get(id)?.missing);
    if (unresolved.length) return { ...plan, unresolved };
    const outside = requiredIds.filter((id) => grants.get(id) === null);
    if (outside.length) return { ...plan, outside };
    const needed = new Set(requiredIds.flatMap((id) => grants.get(id)!.scopes));
    for (const [id, ...required] of checks) {
      const extra = minimum((grant) => {
        const available = personalAgentActions(grant, id);
        return required.every((item) => available?.includes(item) === true);
      });
      if (!extra) {
        const available = personalAgentActions(PERSONAL_AGENT_SCOPES, id) ?? [];
        return { ...plan, missingAction: required.filter((item) => !available.includes(item)).join(', ') };
      }
      for (const scope of extra) needed.add(scope);
    }
    const scopes = PERSONAL_AGENT_SCOPES.filter((scope) => needed.has(scope));
    if (!visible(scopes)) return { ...plan, withheldByHost: true };
    return { ...plan, scopes };
  });
  const eligible = paths.filter((row) => row.scopes);
  // A newly added anyOf tool could still be visible without some of its linked operations.
  // Ask for a branch review instead of silently reporting a union as its grant.
  const review =
    paths.some((row) => row.unresolved) ||
    visible(PERSONAL_AGENT_SCOPES) !== Boolean(eligible.length) ||
    (!selections &&
      paths[0]?.scopes?.some((scope) => visible(PERSONAL_AGENT_SCOPES.filter((candidate) => candidate !== scope))));
  if (review)
    return {
      status: 'review',
      reason: 'Check the branch requirements against the dispatcher and contract',
      paths: paths.map(({ scopes: _, ...path }): Path => path),
    };
  const status = !eligible.length ? 'unavailable' : eligible.length === plans.length ? 'eligible' : 'partial';
  return { status, paths };
}
