import type { TriageChange } from '../../moderation/triage-action';
import type { Triage, TriageCase } from '../../moderation/triage-model';

export function changeAssignment(
  report: { id: string; triage: Triage },
  change: TriageChange,
  viewer: string,
  notes: Map<string, NonNullable<TriageCase['notes']>>,
) {
  const state = report.triage;
  if (state.revision !== change.revision) return false;
  switch (change.action) {
    case 'claim':
      if (state.assigneeId && state.offeredTo !== viewer) return false;
      state.assigneeId = viewer;
      state.offeredTo = null;
      break;
    case 'release':
    case 'cancel':
      if (state.assigneeId !== viewer) return false;
      if (change.action === 'release') state.assigneeId = null;
      state.offeredTo = null;
      break;
    case 'offer':
      if (state.assigneeId !== viewer || change.accountId === viewer) return false;
      state.offeredTo = change.accountId;
      break;
    case 'priority':
      state.urgent = change.urgent;
      break;
    case 'note':
      notes.set(report.id, [
        { revision: state.revision + 1, actorId: viewer, text: change.text, writtenAt: new Date().toISOString() },
        ...(notes.get(report.id) ?? []).slice(0, 9),
      ]);
      break;
    default:
      return false;
  }
  state.revision++;
  return true;
}
