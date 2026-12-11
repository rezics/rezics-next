import { useState, type ReactNode } from 'react';

/** Mount a controller on first use. Revocation drops the whole owner, including its draft and request keys. */
export function RetainedPanel({ active, children }: { active: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  if (!active && !opened) return null;
  return (
    <div hidden={!active} inert={!active} className="min-w-0 space-y-5">
      {children}
    </div>
  );
}
