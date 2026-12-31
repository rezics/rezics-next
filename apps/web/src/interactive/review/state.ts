import type { InteractiveSummary } from '@rezics/operations/interactive-post';
import { m } from '../../paraglide/messages.js';

export function stateTitle(state: InteractiveSummary['state']) {
  return {
    pending: m.studio_interactive_pending,
    approved: m.studio_interactive_approved,
    rejected: m.studio_interactive_rejected,
    published: m.creator_editions_published,
    suspended: m.studio_interactive_suspended,
    withdrawn: m.creator_editions_withdrawn,
  }[state]();
}
