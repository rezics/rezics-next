import {
  CHARGE_CATEGORIES,
  VERSIONED_CHARGE_CATEGORIES,
  type DriveCategory,
  type DriveRequest,
  type DriveResponse,
} from '@rezics/operations/drive';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { Calculator } from 'lucide-react';
import type { FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { AccountPolicy, type PolicyEditor, PolicyReview, ReviewActions, usePolicyRule } from './account-policy';
import { category } from './state';

type Selector = DriveRequest['chargeRule'];
type Policy = DriveRequest['chargePolicy'];
type Rule = DriveResponse['chargeRule'];
type Settings = Rule['effective'];
function source(account: boolean, custom: boolean) {
  if (account) return custom ? m.access_account() : m.drive_charge_default();
  return custom ? m.drive_charge_default() : m.drive_charge_builtin();
}

function payer(value: Settings['historyTarget']) {
  return { owner: m.access_account, distribution: m.drive_distribution, archive: m.drive_archive }[value]();
}

export function ChargePolicy({ account, category: kind }: { account: string; category: DriveCategory }) {
  const supported = CHARGE_CATEGORIES.find((value) => value === kind);
  if (!supported) return null;
  return (
    <AccountPolicy<Policy>
      account={account}
      label={m.drive_charge_title()}
      title={m.drive_charge_title() + ' · ' + category(supported)}
      description={m.drive_charge_future()}
      icon={<Calculator />}
    >
      {(accountId, editor) => <RuleForm {...editor} target={{ accountId, category: supported, resourceId: null }} />}
    </AccountPolicy>
  );
}

function RuleForm({ target, command, close, draft, stage, back, reload }: PolicyEditor<Policy> & { target: Selector }) {
  const result = usePolicyRule('chargeRule', target, { command, reload });
  if (!result.value) return result.notice;
  const observed = result.value;
  const versioned = VERSIONED_CHARGE_CATEGORIES.some((kind) => kind === target.category);
  const { effective, effectiveRevision, inherited, settings } = observed;
  const next = draft?.settings;
  const unchanged =
    settings && next && (Object.keys(settings) as (keyof Settings)[]).every((key) => settings[key] === next[key]);
  function change(next: Settings | null) {
    stage({
      ...target,
      expectedRevision: observed.revision,
      expectedEffectiveRevision: observed.effectiveRevision,
      expectedInheritedRevision: observed.inheritedRevision,
      settings: next,
    });
  }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const currentPercent = Number(values.get('currentPercent'));
    change({
      currentPercent,
      historyPercent: versioned ? Number(values.get('historyPercent')) : currentPercent,
      releaseTarget: versioned ? (values.get('releaseTarget') as Settings['releaseTarget']) : 'owner',
      historyTarget: versioned ? (values.get('historyTarget') as Settings['historyTarget']) : 'owner',
      allowanceBytes: Number(values.get('allowanceBytes')),
    });
  }
  return (
    <>
      {!draft && result.notice}
      <form hidden={!!draft} onSubmit={review}>
        <p className="text-muted-foreground">
          {source(!!target.accountId, !!settings)} · {m.drive_rule_version()} {effectiveRevision}
        </p>
        {versioned && (
          <div className="mt-2 grid grid-cols-2 items-end gap-2">
            <ChoiceField
              label={m.drive_charge_releases()}
              name="releaseTarget"
              items={(['owner', 'distribution'] as const).map((value) => ({ value, label: payer(value) }))}
              defaultValue={effective.releaseTarget}
              wrap
            />
            <ChoiceField
              label={m.drive_charge_past()}
              name="historyTarget"
              items={(['owner', 'distribution', 'archive'] as const).map((value) => ({ value, label: payer(value) }))}
              defaultValue={effective.historyTarget}
              wrap
            />
            <p className="col-span-2 text-muted-foreground">{m.drive_charge_unreleased()}</p>
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 items-end gap-2">
          <label className="grid gap-1">
            {versioned ? m.drive_charge_current() : m.drive_charge_rate()} (%)
            <Input
              type="number"
              name="currentPercent"
              required
              min={0}
              max={100}
              inputMode="numeric"
              defaultValue={effective.currentPercent}
            />
          </label>
          {versioned && (
            <label className="grid gap-1">
              {m.drive_charge_older()} (%)
              <Input
                type="number"
                name="historyPercent"
                required
                min={0}
                max={100}
                inputMode="numeric"
                defaultValue={effective.historyPercent}
              />
            </label>
          )}
          <label className={versioned ? 'col-span-2 grid gap-1' : 'grid gap-1'}>
            {m.drive_charge_allowance()} (B)
            <Input
              type="number"
              name="allowanceBytes"
              required
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              inputMode="numeric"
              defaultValue={effective.allowanceBytes}
            />
          </label>
        </div>
        <p className="mt-2 text-muted-foreground">{m.drive_charge_deduct()}</p>
        <ReviewActions
          label={m.drive_charge_title()}
          close={close}
          restore={settings ? () => change(null) : undefined}
        />
      </form>
      {draft && (
        <PolicyReview
          stale={result.notice}
          label={m.drive_charge_title()}
          rows={comparison({
            versioned,
            before: observed,
            after: draft.settings ?? result.observed?.inherited ?? inherited,
            draft,
          })}
          unchanged={!!unchanged}
          command={command}
          back={back}
          confirm={() => void command.run('chargePolicy', draft, close)}
        />
      )}
    </>
  );
}

function comparison({
  versioned,
  before,
  after,
  draft,
}: {
  versioned: boolean;
  before: Rule;
  after: Settings;
  draft: Policy;
}) {
  const from = before.effective;
  const rows = [
    [
      m.drive_charge_source(),
      source(!!draft.accountId, !!before.settings),
      source(!!draft.accountId, !!draft.settings),
    ],
    ...(versioned
      ? [
          [m.drive_charge_releases(), payer(from.releaseTarget), payer(after.releaseTarget)],
          [m.drive_charge_past(), payer(from.historyTarget), payer(after.historyTarget)],
        ]
      : []),
    [
      versioned ? m.drive_charge_current() : m.drive_charge_rate(),
      from.currentPercent + '%',
      after.currentPercent + '%',
    ],
    ...(versioned ? [[m.drive_charge_older(), from.historyPercent + '%', after.historyPercent + '%']] : []),
    [m.drive_charge_allowance(), from.allowanceBytes, after.allowanceBytes],
  ];
  return rows;
}
