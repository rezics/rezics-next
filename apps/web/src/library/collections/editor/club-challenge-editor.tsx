import { readingChallengeLimit, validReadingChallenge, type ReadingChallenge } from '@rezics/operations/resource';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { m } from '../../../paraglide/messages.js';
import type { CollectionMember } from '../../reads';
import { ChallengeMinimum } from '../challenge-minimum';
import { clubLabels } from '../club-labels';
import { memberTitle } from '../collection-resource';
import { readingDate, readingTarget } from '../reading-schedule';

export function ClubChallengeEditor({
  anchor,
  members,
  rule,
  change,
}: {
  anchor: string;
  members: readonly CollectionMember[];
  rule: ReadingChallenge | undefined;
  change: (rule: ReadingChallenge | undefined) => void;
}) {
  const text = clubLabels();
  if (!validReadingChallenge({ minimum: 1, members: [anchor] })) return null;
  const rows = members.flatMap((member, index) => {
    const target = readingTarget(member.note);
    return member.id !== anchor &&
      validReadingChallenge({ minimum: 1, members: [member.id] }) &&
      target &&
      (member.subject || member.resource) &&
      member.destination?.state !== 'unavailable'
      ? [
          {
            id: member.id,
            label: m.library_member_occurrence({ position: index + 1, title: memberTitle(member) }),
            target,
          },
        ]
      : [];
  });
  const outside = rule?.members.filter((id) => id !== anchor && !rows.some((row) => row.id === id)) ?? [];
  function select(id: string, checked: boolean) {
    if (!rule) return;
    const next = checked ? [...rule.members, id] : rule.members.filter((member) => member !== id);
    if (!next.length) return change(undefined);
    change({
      members: next,
      minimum: rule.minimum === rule.members.length ? next.length : Math.min(rule.minimum, next.length),
    });
  }
  return (
    <fieldset className="min-w-0 space-y-2 text-sm">
      <label className="ui-control flex cursor-pointer items-center gap-2 font-medium">
        <Checkbox
          checked={!!rule}
          onCheckedChange={(checked) => change(checked ? { members: [anchor], minimum: 1 } : undefined)}
        />
        {text.club}
      </label>
      {rule && (
        <>
          <p className="text-muted-foreground">{text.pick}</p>
          <div className="max-h-52 divide-y overflow-y-auto border-y">
            {rows.map(({ id, label, target }) => (
              <label key={id} className="ui-control flex h-auto cursor-pointer items-center gap-3 py-2">
                <Checkbox
                  checked={rule.members.includes(id)}
                  disabled={rule.members.length >= readingChallengeLimit && !rule.members.includes(id)}
                  onCheckedChange={(checked) => select(id, checked === true)}
                />
                <span className="min-w-0 wrap-anywhere">
                  {label}
                  <span className="block text-muted-foreground">
                    {target.chapter} · {readingDate(target.day, getLocale())}
                  </span>
                </span>
              </label>
            ))}
            {outside.map((id) => (
              <div key={id} className="flex flex-wrap items-center gap-2 py-1">
                <label className="ui-control flex cursor-pointer items-center gap-2">
                  <Checkbox checked onCheckedChange={() => select(id, false)} />
                  {m.collection_plan_missing()}
                </label>
                <ResourceIdentifier value={id} />
              </div>
            ))}
          </div>
          <ChallengeMinimum
            total={rule.members.length}
            value={rule.minimum}
            change={(minimum) => change({ ...rule, minimum })}
          />
          <p className="text-muted-foreground">{text.scope}</p>
        </>
      )}
    </fieldset>
  );
}
