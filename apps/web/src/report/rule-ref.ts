import { isRealmRuleBlockId } from '@rezics/document/realm-rules';
import * as v from 'valibot';
import { isPublicationScopeId } from '../threads/publication-scope';

const id = v.custom<string>(isPublicationScopeId);
export const reportRuleRefSchema = v.strictObject({
  postId: id,
  revisionId: id,
  blockId: v.custom<string>(isRealmRuleBlockId),
});

export type ReportRuleRef = v.InferOutput<typeof reportRuleRefSchema>;

export function isReportRuleRef(value: unknown): value is ReportRuleRef {
  return v.is(reportRuleRefSchema, value);
}
