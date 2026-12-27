import { useId, type ReactNode } from 'react';
import { Award } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { AchievementDate } from './achievement-date';
import type { AchievementBadge, AchievementUnlockNotice } from './contracts';

function AchievementSummary({ children, description }: { children: ReactNode; description?: string }) {
  const headingId = useId();
  const descriptionId = description ? `${headingId}-description` : undefined;
  return (
    <section aria-labelledby={headingId} aria-describedby={descriptionId}>
      <h2 className="flex items-center gap-2 text-lg font-semibold" id={headingId}>
        <Award aria-hidden="true" className="size-5 shrink-0 text-primary" />
        {m.rwearned_title()}
      </h2>
      {description && (
        <p id={descriptionId} className="mt-1 text-sm text-balance wrap-anywhere text-muted-foreground">
          {description}
        </p>
      )}
      <ul className="mt-3 divide-y divide-border border-y border-border">{children}</ul>
    </section>
  );
}

export function ProfileAchievements({ badges }: { badges: readonly AchievementBadge[] }) {
  if (!badges.length) return null;
  return (
    <AchievementSummary>
      {badges.map(({ key, title, description, earnedAt }) => (
        <li className="min-w-0 py-3 text-sm wrap-anywhere" key={key}>
          <p className="font-medium">{title}</p>
          {description && description !== title ? <p className="text-muted-foreground">{description}</p> : null}
          <span className="text-xs text-muted-foreground">
            <AchievementDate value={earnedAt} />
          </span>
        </li>
      ))}
    </AchievementSummary>
  );
}

export function AchievementUnlockNotices({
  notices,
  renderProofLink,
}: {
  notices: readonly AchievementUnlockNotice[];
  renderProofLink: (notice: AchievementUnlockNotice) => ReactNode;
}) {
  if (!notices.length) return null;
  return (
    <AchievementSummary description={m.rwearned_inbox_scope()}>
      {notices.map((notice) => (
        <li
          key={notice.id}
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 py-1 text-sm wrap-anywhere"
        >
          {renderProofLink(notice)}
          <span className="text-xs text-muted-foreground">
            {m.rwearned_earned()} <AchievementDate value={notice.earnedAt} />
          </span>
        </li>
      ))}
    </AchievementSummary>
  );
}
