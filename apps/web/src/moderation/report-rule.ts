import type { KernelClient } from '@rezics/client';
import { realmRuleSections } from '@rezics/document/realm-rules';
import { readWithin } from '../kernel/read-deadline';
import { isReportRuleRef, type ReportRuleRef } from '../report/rule-ref';

export type ReportRule = {
  ruleRef?: ReportRuleRef;
  citedRule?: { number: number; title: string; description: string };
};

/** Only moderator reads can retain the category after a reporter erasure removes the citation. */
export function reportRuleFields(row: object, kind: string, reason: string): Pick<ReportRule, 'ruleRef'> {
  if (reason !== 'realm_rule' && !('ruleRef' in row)) return {};
  if (reason !== 'realm_rule' || (kind !== 'post' && kind !== 'thread')) throw new Error('Invalid report rule target');
  if (!('ruleRef' in row) && 'reporterId' in row && row.reporterId === null) return {};
  if (!('ruleRef' in row) || !isReportRuleRef(row.ruleRef)) throw new Error('Invalid report rule reference');
  const { postId, revisionId, blockId } = row.ruleRef;
  return { ruleRef: { postId, revisionId, blockId } };
}

/** Read just the cited revision with the admitted viewer. Never follow today's rules or the reported Post. */
export async function withCitedRule<T extends ReportRule>(
  client: Pick<KernelClient, 'posts'>,
  authorization: string,
  report: T,
  caller?: AbortSignal,
): Promise<T> {
  const ref = report.ruleRef;
  if (!ref) return report;
  try {
    const result = await readWithin(
      (signal) =>
        client
          .posts({ id: ref.postId })
          .revisions({ revisionId: ref.revisionId })
          .get({
            headers: { authorization },
            fetch: { cache: 'no-store', redirect: 'manual', signal },
          }),
      caller,
      3_000,
    );
    if (result.error || result.status !== 200) return report;
    const post = result.data.post;
    if (
      post.id !== ref.postId ||
      post.availability !== 'available' ||
      post.revisionId !== ref.revisionId ||
      post.visibility !== 'published'
    )
      return report;
    const sections = realmRuleSections(post.body);
    const index = sections.findIndex(({ blockId }) => blockId === ref.blockId);
    const section = sections[index];
    if (!section) return report;
    return { ...report, citedRule: { number: index + 1, title: section.title, description: section.description } };
  } catch {
    caller?.throwIfAborted();
    // A revoked, unavailable or malformed source cannot erase the independent receipt.
    return report;
  }
}
