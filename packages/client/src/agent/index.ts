import type { PublishingAs } from '@rezics/access';
import { publishingTools } from './publishing.ts';
import { benchmarkTools } from './benchmarks.ts';
import { blogTools } from './blog.ts';
import { openingTools, type OpeningPreview, type OpeningSelection } from './openings.ts';
import { Type as t } from 'typebox';
import { conversationTools } from '../conversation-agent.ts';
import { catalogueTools } from './catalogue.ts';
import { meaningTool } from './meaning.ts';
import { readingTools } from './reading.ts';
import { seriesTools } from './series.ts';
import { feedTools } from './feeds.ts';
import { subjectTools } from './subjects.ts';
import { knowledgeTools } from './knowledge.ts';
import { libraryTools } from './library.ts';
import { ratingTools } from './ratings.ts';
import { viewTools } from './views.ts';
import { handoffTools } from './handoff.ts';
import { studioTools } from './studio.ts';
import { collectionsTools } from './collections.ts';
import { communityTools, type CommunitySelection } from './community.ts';
import { changesTools } from './changes.ts';
import { rulesTools, type RuleSelection } from './rules.ts';
import { continuityTools, type ContinuitySelection } from './continuity.ts';
import { AgentError, closed, dispatcher, tool, type AgentOptions, type AgentTool } from './runtime.ts';

export { AgentError, type AgentOptions, type OpeningPreview, type OpeningSelection };
export { manualAgentToken, reviewAgentProposal } from './runtime.ts';
export { withManualTokenGuard } from './manual-host.ts';
export { checkChanges, type ChangeScope, type ChangeCheck } from './changes.ts';
export type {
  KnowledgeTableSelection,
  KnowledgeTableWindow,
  KnowledgeTableCreation,
  KnowledgeTableRevision,
  KnowledgeTableProposal,
  KnowledgeTableReceipt,
} from './knowledge-table.ts';
export {
  createCollectionReviewHost,
  inspectCollectionReview,
  revokeCollectionReview,
  type CollectionReviewStore,
} from './collection-review.ts';
export { createWatchHost, inspectWatch, pauseWatch, removeWatch, type WatchStore, type WatchSource } from './watch.ts';
export { previewRule, type RulePreview, type PersonalRule, type RuleRequest } from './rules.ts';
export {
  createContinuityHost,
  revokeContinuity,
  purgeContinuity,
  type ContinuityStore,
  type ContinuityScope,
} from './continuity.ts';
export type { CommunitySelection, RuleSelection, ContinuitySelection };
export type {
  AgentAccess,
  AgentActivity,
  AgentDecision,
  AgentHost,
  AgentPolicy,
  PersonalAgentSession,
} from './host-approval.ts';

export const agentTopics = [
  'api',
  'subjects',
  'reading',
  'benchmarks',
  'openings',
  'conversations',
  'knowledge',
  'library',
  'ratings',
  'feeds',
  'publishing',
  'studio',
  'blog',
  'collections',
  'community',
  'handoff',
  'changes',
  'rules',
  'continuity',
] as const;

export interface Guide {
  topic: string;
  name: string;
  description: string;
  href: string;
  read: () => Promise<string>;
}
export interface RezicsAgentOptions extends AgentOptions {
  /** A site selected by the host. Relative Web paths work without one. */
  webOrigin?: string;
  /** Host-selected author and grant. A model cannot select or issue a grant. */
  publishingAs?: PublishingAs;
  /** One reviewed private change. Only an explicit openings topic can use it. */
  openingSelection?: OpeningSelection;
  /** Host-reviewed personal changes and the current local task assignment. */
  communitySelection?: CommunitySelection;
  ruleSelection?: RuleSelection;
  continuity?: ContinuitySelection;
  /** The host binds guide readers to trusted local files. */
  guides?: readonly Guide[];
  /** Select a journey explicitly to add private reading, handoffs or ongoing tasks. */
  topics?: readonly (typeof agentTopics)[number][];
  /** Permit the selected Library host to receive a private export under a write grant. */
  allowLibraryExport?: boolean;
  /** Single-call hosts cannot retain private search or document review positions. */
  dispatcherLifetime?: 'session' | 'call';
}

/** One per-host dispatcher feeds CLI and MCP. The tools listed here are the only callable names. */
export function rezicsAgent(settings: RezicsAgentOptions = {}) {
  const paired = settings.personalSession;
  const policy = settings.host?.policy;
  if (
    policy &&
    (policy.assignment?.taskId !== settings.continuity?.taskId ||
      policy.assignment?.assistantId !== settings.continuity?.assistantId)
  )
    throw new AgentError('Review the current task and assistant assignment in the host.');
  const options = paired
    ? { ...settings, origin: settings.origin ?? paired.origin, accountId: settings.accountId ?? paired.accountId }
    : settings;
  if (
    paired &&
    (options.publishingAs || options.communitySelection || options.openingSelection || options.allowLibraryExport)
  )
    throw new AgentError('Connect a personal client separately from publishing grants, venue access and export.');
  if (
    (options.ruleSelection && !options.topics?.includes('rules')) ||
    (options.continuity && !options.topics?.includes('continuity')) ||
    (options.communitySelection && (!options.topics?.includes('community') || options.publishingAs))
  )
    throw new AgentError('Choose the matching topic for the selected personal workflow.');
  const personal = !!(options.token || options.accountId || paired);
  const guides = options.guides ?? [];
  const summaries = guides.map(({ topic, name, description, href }) => ({ topic, name, description, href }));
  const enabled = (topic: NonNullable<RezicsAgentOptions['topics']>[number]) =>
    !options.topics || options.topics.includes(topic);
  const agent: ReturnType<typeof dispatcher> = dispatcher(options, (context) => {
    const tools: AgentTool[] = [
      tool(
        'rezics_capabilities',
        'List enabled tools and guides. Search descriptions with query, or filter by operationId or effect and follow nextOffset. Pass tool alone for its input schema and effects. Kernel checks each call.',
        t.Object(
          {
            tool: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
            query: t.Optional(t.String({ minLength: 1, maxLength: 160 })),
            operationId: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
            effect: t.Optional(t.Union([t.Literal('read'), t.Literal('change')])),
            offset: t.Optional(t.Integer({ minimum: 0, maximum: 4096 })),
            limit: t.Optional(t.Integer({ minimum: 1, maximum: 32 })),
          },
          closed,
        ),
        ({ tool, ...selection }) => {
          if (tool && Object.keys(selection).length)
            throw new AgentError('Pass tool alone to inspect a particular tool.');
          if (tool) return context.describe(tool);
          if (Object.keys(selection).length) {
            const { query, operationId, effect, offset = 0, limit = 12 } = selection;
            const words = query?.toLowerCase().trim().split(/\s+/u) ?? [];
            const linked = operationId ? new Set(context.toolsFor(operationId)) : null;
            const matches = agent.permissions.filter(({ name }) => {
              if (linked && !linked.has(name)) return false;
              const { annotations, description } = context.describe(name);
              if (effect && annotations.readOnlyHint !== (effect === 'read')) return false;
              const text = (name + ' ' + description).toLowerCase();
              return words.every((word) => text.includes(word));
            });
            return {
              tools: matches.slice(offset, offset + limit).map(({ name, access }) => {
                const { description, annotations, operations } = context.describe(name);
                return { name, access, description, annotations, ...(operations && { operations }) };
              }),
              nextOffset: offset + limit < matches.length ? offset + limit : null,
            };
          }
          return {
            kernelConfigured: !!options.origin,
            accountConfigured: !!(options.origin && options.accountId && (options.token || paired)),
            ...(paired && { personalSession: { expiresAt: paired.expiresAt, scopes: [...paired.scopes] } }),
            guides: summaries,
            tools: agent.permissions,
          };
        },
        'local',
      ),
    ];
    if (guides.length)
      tools.push(
        tool(
          'rezics_guide',
          'Read one local REZICS skill before starting an unfamiliar workflow. Topics are listed by rezics_capabilities.',
          t.Object(
            { topic: t.String({ minLength: 1, maxLength: 64, enum: summaries.map((guide) => guide.topic) }) },
            closed,
          ),
          async ({ topic }) => {
            const guide = guides.find((entry) => entry.topic === topic);
            if (!guide) throw new AgentError('Unknown guide. Read rezics_capabilities for available topics.');
            return { topic, markdown: await guide.read() };
          },
          'local',
        ),
      );
    if (enabled('publishing') && options.publishingAs) tools.push(...publishingTools(context, options.publishingAs));
    if (enabled('api'))
      tools.push(
        ...catalogueTools(context),
        ...viewTools(options.webOrigin),
        meaningTool(() => agent.permissions),
      );
    if (options.topics?.includes('reading')) tools.push(...readingTools(context, personal), ...seriesTools(context));
    if (enabled('subjects')) {
      // A token provider may refresh credentials for one fixed reader. Never sample it to identify a visit.
      const direct =
        options.dispatcherLifetime === 'call' || (typeof options.token === 'function' && !options.accountId);
      const mode = direct ? 'direct' : options.token || paired ? 'account' : 'guest';
      tools.push(...subjectTools(context, options.topics?.includes('library') === true, mode));
    }
    if (enabled('benchmarks')) tools.push(...benchmarkTools(context));
    if (options.topics?.includes('openings'))
      tools.push(...openingTools(context, options.origin, options.openingSelection));
    if (enabled('conversations')) tools.push(...conversationTools(context));
    if (enabled('knowledge')) tools.push(...knowledgeTools(context));
    // Existing hosts did not opt in to private reading sessions or archive delivery.
    if (options.topics?.includes('library')) tools.push(...libraryTools(context, options.allowLibraryExport === true));
    if (options.topics?.includes('ratings'))
      tools.push(
        ...ratingTools(
          context,
          personal,
          options.topics.length === 1 && !options.publishingAs ? options.host : undefined,
        ),
      );
    // A token alone would still personalize Home. Require the full private grant for any account configuration.
    if (enabled('feeds')) tools.push(...feedTools(context, personal));
    if (options.topics?.includes('studio')) tools.push(...studioTools(context, options.dispatcherLifetime));
    if (options.topics?.includes('blog'))
      tools.push(...blogTools(context, personal, !!(options.host?.authorize || options.host?.policy), paired?.scopes));
    if (options.topics?.includes('collections')) tools.push(...collectionsTools(context));
    if (options.topics?.includes('community'))
      tools.push(...communityTools(context, options.origin, options.communitySelection, personal));
    if (options.topics?.includes('handoff')) tools.push(...handoffTools(context));
    if (options.topics?.includes('changes')) tools.push(...changesTools(context));
    if (options.topics?.includes('rules'))
      tools.push(...rulesTools(context, options.origin, options.ruleSelection, paired?.sessionId));
    if (options.topics?.includes('continuity') && options.continuity)
      tools.push(...continuityTools(context, options, options.continuity));
    return tools;
  });
  return agent;
}
