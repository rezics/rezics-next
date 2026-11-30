export type ReportSelection = {
  status: 'all' | 'pending' | 'resolved';
  targetKind: 'all' | 'board' | 'thread' | 'post';
  order: 'newest' | 'oldest';
};
export const DEFAULT_REPORT_SELECTION: ReportSelection = { status: 'all', targetKind: 'all', order: 'newest' };
export function reportSelection(input: Record<string, unknown>): ReportSelection {
  return {
    status: input.status === 'pending' || input.status === 'resolved' ? input.status : 'all',
    targetKind:
      input.targetKind === 'board' || input.targetKind === 'thread' || input.targetKind === 'post'
        ? input.targetKind
        : 'all',
    order: input.order === 'oldest' ? 'oldest' : 'newest',
  };
}
