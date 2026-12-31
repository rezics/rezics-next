import type { PersonalAgentScope } from '@rezics/auth-contract';
import type { agentTopics } from './agent/index.ts';

type ReadScope = Extract<PersonalAgentScope, `agent_${string}:read`>;

// Keep this entry point data-only so Settings never imports the agent runtime.
const starts = [
  ['memos', 'knowledge', 'knowledge_memo_search', 'agent_memos:read'],
  ['notes', 'knowledge', 'knowledge_outline', 'agent_notes:read'],
  ['shelf', 'library', 'library_entry_list', 'agent_library:read'],
  ['year', 'reading', 'reading_report', 'agent_progress:read'],
  ['ratings', 'ratings', 'rating_personal_directory', 'agent_ratings:read'],
  ['lists', 'collections', 'collection_list', 'agent_collections:read'],
  ['studio', 'studio', 'studio_books', 'agent_studio:read'],
  ['feeds', 'feeds', 'feed_read', 'agent_feeds:read'],
] as const satisfies readonly (readonly [string, (typeof agentTopics)[number], string, ReadScope])[];

export type PersonalAgentStartId = (typeof starts)[number][0];

export const personalAgentStarts = Object.freeze(
  starts.map(([id, topic, tool, scope]) =>
    Object.freeze({
      id,
      topic,
      tool,
      scopes: Object.freeze([scope]),
      command: [
        'export REZICS_AGENT_TOPICS=api,' + topic + ' REZICS_AGENT_ACCESS=read',
        'rezics-agent connect --name "Reading desk" --scope ' + scope,
      ].join('\n'),
    }),
  ),
);
