import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { realmRuleSections, type RealmRuleSection } from '@rezics/document/realm-rules';
import { boardCommunitySource } from '../threads/board-community-source';
import { isPublicationScopeId } from '../threads/publication-scope';

export type ReportRuleSource = { kind: 'place' | 'thread' | 'post'; id: string };
export type ReportRuleOptions =
  | { state: 'none' | 'unavailable' }
  | { state: 'available'; postId: string; revisionId: string; sections: readonly RealmRuleSection[] };

const unavailable = { state: 'unavailable' } as const;
const none = { state: 'none' } as const;

/** Resolve only the missing publication context. The report command independently binds the target and pin. */
export async function readReportRuleOptions(
  client: KernelClient,
  source: ReportRuleSource,
  signal: AbortSignal,
): Promise<ReportRuleOptions> {
  const options = { fetch: { cache: 'no-store', redirect: 'manual', signal } } as const;
  let id = source.id;
  if (!isPublicationScopeId(id)) return unavailable;
  if (source.kind === 'post') {
    const result = await client.posts({ id }).get(options);
    const post = result.data?.post;
    if (result.error || post?.id !== id || post.availability !== 'available' || !isPublicationScopeId(post.threadId))
      return unavailable;
    id = post.threadId;
  }
  if (source.kind !== 'place') {
    const result = await client.threads({ id }).get(options);
    const thread = result.data?.thread;
    if (result.error || thread?.id !== id || !isPublicationScopeId(thread.placeId)) return unavailable;
    id = thread.placeId;
  }
  if (id === PAGE_GLOBAL_CONTEXT) return none;
  const result = await client.realms({ realmId: id }).presentation.get(options);
  if (result.error || result.status !== 200) return unavailable;
  const board = { realmId: id, community: result.data?.community };
  const presentation = boardCommunitySource(board);
  if (presentation?.state !== 'available') return unavailable;
  const { rules } = presentation.value;
  if (rules.state !== 'available') return rules.state === 'none' ? none : unavailable;
  const { postId, revisionId, body } = rules.value;
  if (!isPublicationScopeId(postId) || !isPublicationScopeId(revisionId)) return unavailable;
  const sections = realmRuleSections(body);
  return sections.length ? { state: 'available', postId, revisionId, sections } : none;
}
