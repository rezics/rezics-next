import { ChoiceField } from '@rezics/ui/choice-field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import type { Labels } from './copy';
import { compareEndings, priorities, questions, type Guide, type Rule } from './model';

type Props = { id: string; t: Labels; rule: Rule; change: (value: Rule) => void; ranked?: Guide[] | undefined };

export function Rules({ id, t, rule, change, ranked }: Props) {
  const items = priorities.map((value) => ({ value, label: t[value] }));
  const omitted = ranked?.filter((guide) => compareEndings(guide, rule, 'verdict').verdict !== 'match');
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3">
      <h2
        id={id}
        tabIndex={-1}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-lg font-semibold"
      >
        {t.rule}
      </h2>
      <ChoiceField
        wrap
        aria-label={t.ending}
        value={rule.scope}
        items={[
          { value: 'any', label: t.any },
          { value: 'all', label: t.all },
        ]}
        onValueChange={(scope: Rule['scope']) => change({ ...rule, scope })}
      />
      <div className="divide-y">
        {questions.map((key) => {
          const need = rule.needs[key];
          const without: Rule = { ...rule, needs: { ...rule.needs, [key]: 'ignore' } };
          const extra = omitted?.filter(
            (guide) => compareEndings(guide, without, 'verdict').verdict === 'match',
          ).length;
          return (
            <div key={key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_42%] items-center gap-2 py-2 text-sm">
              <label htmlFor={id + key} className="min-w-0">
                {t[key]}
                {extra ? (
                  <span className="block text-muted-foreground">
                    {t.impact} · +{extra}
                  </span>
                ) : null}
              </label>
              <ChoiceField
                id={id + key}
                items={items}
                wrap
                value={need}
                onValueChange={(value) => change({ ...rule, needs: { ...rule.needs, [key]: value } })}
              />
            </div>
          );
        })}
      </div>
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={rule.countOpen}
          onCheckedChange={(countOpen) => change({ ...rule, countOpen })}
        />
        {t.countOpen}
      </label>
    </section>
  );
}
