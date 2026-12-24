import { LockKeyhole, Users } from 'lucide-react';
import type { View } from '@rezics/vault';
import { access } from './messages';
import { itemAudience } from './model';

export function ItemAudience({ view, audience }: { view?: View; audience: ReturnType<typeof itemAudience> }) {
  const Icon = audience.readers ? Users : LockKeyhole;
  return (
    <span className="block min-w-0 text-sm text-foreground">
      <span className="flex items-start gap-2">
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          {view && <bdi className="block font-semibold">{view.name}</bdi>}
          <span className={view ? 'block text-xs text-muted-foreground' : undefined}>
            {access.readers(audience.readers)}
          </span>
        </span>
      </span>
      {audience.standby > 0 && <span className="mt-1 block pl-6">{access.standby(audience.standby)}</span>}
    </span>
  );
}
