import { clubLabels } from './club-labels';

export function ChallengeMinimum({
  total,
  value,
  change,
}: {
  total: number;
  value: number;
  change: (minimum: number) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      {clubLabels().rule}
      <select
        className="ui-control rounded-md border bg-background px-3 tabular-nums"
        value={value}
        onChange={(event) => change(Number(event.target.value))}
      >
        {Array.from({ length: total }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1} / {total}
          </option>
        ))}
      </select>
    </label>
  );
}
