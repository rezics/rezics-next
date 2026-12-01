import { useId, type ReactNode } from 'react';
import { Award } from 'lucide-react';
import { AchievementDate } from './achievement-date';
import type { AchievementBadge, AchievementUnlockNotice } from './contracts';

export function ProfileAchievements({ badges }: { badges: readonly AchievementBadge[] }) {
  const headingId = useId();
  if (badges.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 className="text-lg font-semibold" id={headingId}>
        Achievements
      </h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {badges.map(({ key, title, description, earnedAt }) => (
          <li className="flex min-w-0 items-start gap-3 rounded-xl border border-border p-3" key={key}>
            <Award aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{description}</p>
              <span className="text-xs text-muted-foreground">
                <AchievementDate value={earnedAt} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AchievementUnlockNotices({
  notices,
  renderProofLink,
}: {
  notices: readonly AchievementUnlockNotice[];
  renderProofLink?: (notice: AchievementUnlockNotice) => ReactNode;
}) {
  const headingId = useId();
  if (notices.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 className="text-lg font-semibold" id={headingId}>
        Achievement notices
      </h2>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {notices.map((notice) => {
          const { id, title, description, earnedAt } = notice;
          return (
            <li className="flex min-w-0 items-start gap-3 py-3" key={id}>
              <Award aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium">Achievement earned · {title}</p>
                <p className="text-sm text-muted-foreground">{description}</p>
                <span className="text-xs text-muted-foreground">
                  <AchievementDate value={earnedAt} />
                </span>
                {renderProofLink?.(notice)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
