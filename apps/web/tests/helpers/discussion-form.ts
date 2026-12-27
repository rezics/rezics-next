import type { FormResult } from '../../src/threads/discussion-form-transport';
import type { DiscussionClassificationsPage } from '@rezics/client';
export const realmWithForm = '0192f3a0-6c1e-7b2a-9d4e-000000000087';
export const optionId = '0192f3a0-6c1e-7b2a-9d4e-000000000088';

export function discussionForm(realmId: string): DiscussionClassificationsPage {
  const configured = realmId === realmWithForm;
  return {
    realmId,
    canManage: false,
    supportsAnswerStatus: false,
    coverage: 'current',
    policyRevision: configured ? 7 : 0,
    subjects: [],
    discussions: [],
    thread: null,
    nextCursor: null,
    fields: configured
      ? [
          {
            id: '0192f3a0-6c1e-7b2a-9d4e-000000000089',
            name: 'Section',
            source: 'assignment',
            required: true,
            maximum: 1,
            options: [{ id: optionId, label: 'Compare editions', managerOnly: false }],
          },
        ]
      : [],
  };
}
export async function readDiscussionForm({ data }: { data: { realmId: string } }): Promise<FormResult> {
  return { kind: 'ready', page: discussionForm(data.realmId), typeLabels: {} };
}
