import { m } from '../../paraglide/messages.js';
import type { Page } from './data';

export function accountStatus(state: Extract<Page, { status: 'ready' }>['currentState']) {
  switch (state) {
    case 'active':
      return m.rwaccountstop_active();
    case 'suspended':
      return m.rwaccountstop_suspended();
    case 'pending':
      return m.rwaccountstop_pending();
    case 'deleted':
      return m.rwaccountstop_deleted();
    default:
      return m.lifecycle_state_unavailable();
  }
}
