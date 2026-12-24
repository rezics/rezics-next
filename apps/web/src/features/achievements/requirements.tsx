import { Progress } from '@rezics/ui/shadcn/progress';
import { m } from '../../paraglide/messages.js';
import type { AchievementRequirement } from './contracts';

export function AchievementRequirements({ requirements }: { requirements: readonly AchievementRequirement[] }) {
  const achievementSourceLabel = {
    'approved-post': m.rwproofreturn_post(),
    'adopted-catalogue-correction': m.rwproofreturn_correction(),
  };
  return (
    <ul className="grid gap-2 text-sm">
      {requirements.map(({ source, count, required }) => (
        <li className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1" key={source}>
          <span>{achievementSourceLabel[source]}</span>
          <span className="tabular-nums">
            {count} / {required}
          </span>
          <Progress
            aria-label={achievementSourceLabel[source]}
            aria-valuetext={`${count} of ${required}`}
            className="col-span-2 [&_[data-slot=progress-track]]:h-2"
            max={required}
            value={Math.min(count, required)}
          />
        </li>
      ))}
    </ul>
  );
}
