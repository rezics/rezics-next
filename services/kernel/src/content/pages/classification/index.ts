import {
  type PageClassification,
  type PageCommandFor,
  type PageFilingChange,
  type PageReceipt,
  pageClassificationLimits,
  validatePageClassification,
  validatePageFiling,
} from '@rezics/blog';
import { jsonObjectParameter } from '../../../database/json.ts';
import { newId } from '../../../route/route.ts';
import { conflict, deny, invalid, query, requireRole, type PageWrite } from '../operation.ts';
import configure from './configure.sql';

export function validateFiling(change: PageFilingChange): void {
  switch (validatePageFiling(change)) {
    case 'stale':
      return conflict();
    case 'protected':
      return deny();
    case 'invalid':
      return invalid();
  }
}

/** A supplied ID only identifies an existing member of the same field on this Page.
 * Bind references after assigning all IDs so a parent can follow its child in presentation order.
 */
function bindPolicy(route: number, previous: PageClassification, policy: PageClassification): PageClassification {
  const fields = policy.fields.map((field) => {
    const retained = previous.fields.find((item) => item.id === field.id);
    const ids = new Map<string, string>();
    for (const option of field.options) {
      const existing = retained?.options.find((item) => item.id === option.id);
      ids.set(option.id, existing?.id ?? newId(route));
    }
    return {
      ...field,
      id: retained?.id ?? newId(route),
      options: field.options.map((option) => ({
        ...option,
        id: ids.get(option.id)!,
        ...(option.parentId ? { parentId: ids.get(option.parentId)! } : {}),
      })),
    };
  });
  return { revision: previous.revision + 1, fields };
}

export async function change(ctx: PageWrite, input: PageCommandFor<'setFields'>): Promise<PageReceipt> {
  requireRole(ctx, 'owner', 'admin');
  const { page, pageId, route } = ctx;
  if (validatePageClassification(input.policy)) invalid();
  if (
    input.policy.revision !== page.classification.revision ||
    input.policy.revision === pageClassificationLimits.revision
  )
    conflict();
  const policy = bindPolicy(route, page.classification, input.policy);
  const versionId = newId(route);
  const result = await query(ctx.tx)(configure, {
    route,
    page_id: pageId,
    expected: page.versionId,
    classification: jsonObjectParameter(policy),
    version_id: versionId,
    at: ctx.now.toISOString(),
  });
  if (result.rowCount !== 1) conflict();
  return { pageId, versionId };
}
