import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';

/** Each command result can offer a single current read. A new operation retires the offer. */
export function useClaimRead<T extends { busy: boolean; followUp?: boolean }>(
  owner: { getSnapshot: () => T },
  snapshot: T,
  active: boolean,
  read: () => void,
) {
  const pending = active && snapshot.followUp && !snapshot.busy;
  useVisibleRead(snapshot, pending ? 0 : null, () => {
    if (owner.getSnapshot() === snapshot) read();
  });
  return pending ? { ...snapshot, busy: true } : snapshot;
}
