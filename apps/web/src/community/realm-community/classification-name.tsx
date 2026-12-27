import { BadgeCheck } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

export function ClassificationName({ label, approved }: { label: string; approved: boolean }) {
  if (!approved) return <bdi className="wrap-anywhere">{label}</bdi>;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
      <BadgeCheck aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0">
        <bdi>{label}</bdi> · {m.rcm_approved_link()}
      </span>
    </span>
  );
}
