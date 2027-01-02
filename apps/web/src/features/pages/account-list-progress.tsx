import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';

export type ProfileCheck = { owner: string; receipt: unknown; read: () => void };
type Register = (slot: HTMLDivElement, retryAt: number | undefined) => () => void;
const ListCheck = createContext<{ register: Register; receipt: unknown } | null>(null);

/** Several displayed lists can share one public profile read. Never check hidden or unmounted lists. */
export function AccountListProgress({ check, children }: { check: ProfileCheck; children: ReactNode }) {
  const [slots, setSlots] = useState<ReadonlyMap<HTMLDivElement, number | undefined>>(() => new Map());
  const register = useCallback<Register>((slot, retryAt) => {
    setSlots((current) => new Map(current).set(slot, retryAt));
    return () =>
      setSlots((current) => {
        const next = new Map(current);
        next.delete(slot);
        return next;
      });
  }, []);
  const target = slots.keys().next().value;
  const retryAt = Math.max(0, ...Array.from(slots.values(), (value) => value ?? 0));
  const value = useMemo(() => ({ register, receipt: check.receipt }), [register, check.receipt]);
  return (
    <ListCheck.Provider value={value}>
      {children}
      {target && (
        <SearchProgress
          key={check.owner}
          receipt={check.receipt}
          target={target}
          delay={preparationDelay}
          limit={8}
          retryAt={retryAt}
          read={check.read}
        />
      )}
    </ListCheck.Provider>
  );
}

export function useListCheck() {
  return useContext(ListCheck);
}

export function AccountListWait({
  check,
  retryAt,
  retryAfter,
}: {
  check: NonNullable<ReturnType<typeof useListCheck>>;
  retryAt?: number | undefined;
  retryAfter?: string | undefined;
}) {
  const attach = useCallback(
    (slot: HTMLDivElement | null) => {
      if (slot) return check.register(slot, retryAt ?? parseRetryAfterDeadline(retryAfter ?? null, Date.now()));
    },
    [check, retryAt, retryAfter],
  );
  return <div ref={attach} className="empty:hidden" />;
}
