import { DEFAULT_INBOX_SELECTION, isInboxKindFilter, isInboxSelection, noticeId } from './inbox-decode';
import { MAX_INBOX_CURSOR_LENGTH } from './inbox-work';

export function detailNoticeId(value: unknown): value is string {
  return noticeId(value) && value.length <= 128 && !/[\u0000-\u001f\u007f]/.test(value);
}

/** The address selects a window. The native read still admits the cursor for the current viewer and filters. */
export function inboxPageSearch({ selection, kind, cursor }: Record<string, unknown>) {
  const selected = isInboxSelection(selection) ? selection : DEFAULT_INBOX_SELECTION;
  const validFilters =
    (selection === undefined || selected === selection) && (kind === undefined || isInboxKindFilter(kind));
  return {
    selection: selected,
    ...(isInboxKindFilter(kind) ? { kind } : {}),
    ...(validFilters && typeof cursor === 'string' && cursor.length > 0 && cursor.length <= MAX_INBOX_CURSOR_LENGTH
      ? { cursor }
      : {}),
  };
}
