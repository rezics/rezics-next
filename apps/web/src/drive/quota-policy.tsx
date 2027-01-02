import { ENFORCED_QUOTA_CATEGORIES, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { Settings2 } from 'lucide-react';
import type { FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { AccountPolicy, type PolicyEditor, PolicyReview, ReviewActions, usePolicyRule } from './account-policy';
import { category } from './state';

type Selector = DriveRequest['quotaRule'];
type Policy = DriveRequest['policy'];
type Settings = DriveResponse['quotaRule']['effective'];

export function quotaMode(value: Settings['mode']) {
  return { observe: m.drive_observe, warn: m.drive_warn, enforce: m.drive_enforce }[value]();
}

function source(overridden: boolean) {
  return overridden ? m.drive_charge_account() : m.drive_charge_default();
}

export function QuotaPolicy({ account, kind }: { account: string; kind: Selector['category'] }) {
  return (
    <AccountPolicy<Policy>
      account={account}
      label={m.drive_policy()}
      title={m.drive_policy() + ' · ' + category(kind)}
      description={m.drive_quota_effect()}
      icon={<Settings2 />}
    >
      {(accountId, editor) => <LimitForm {...editor} target={{ accountId, category: kind }} />}
    </AccountPolicy>
  );
}

function LimitForm({
  target,
  command,
  close,
  draft,
  stage,
  back,
  reload,
}: PolicyEditor<Policy> & { target: Selector }) {
  const result = usePolicyRule('quotaRule', target, { command, reload });
  if (!result.value) return result.notice;
  const { effective, inherited, revision, defaultRevision, overridden } = result.value;
  const required = target.category === 'gallery_pending';
  const modes: Settings['mode'][] = ['observe', 'warn'];
  if (ENFORCED_QUOTA_CATEGORIES.some((kind) => kind === target.category)) modes.push('enforce');
  const next = draft?.settings ?? result.observed?.inherited ?? inherited;
  const unchanged =
    (!target.accountId || overridden) &&
    !!draft?.settings &&
    next.mode === effective.mode &&
    next.limitBytes === effective.limitBytes &&
    next.limitFiles === effective.limitFiles;
  function change(settings: Settings | null) {
    command.report(undefined);
    stage({ ...target, expectedRevision: revision, expectedDefaultRevision: defaultRevision, settings });
  }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => (data.get(key) ? Number(data.get(key)) : null);
    const limitBytes = value('bytes');
    const limitFiles = value('files');
    const mode = required ? 'enforce' : (data.get('mode') as Settings['mode']);
    if (!modes.includes(mode) || (required && (limitFiles === null || limitBytes === null)))
      return command.report(m.drive_invalid());
    if (mode !== 'observe' && limitBytes === null && limitFiles === null)
      return command.report(m.drive_quota_required());
    change({ mode, limitBytes, limitFiles });
  }
  return (
    <>
      {!draft && result.notice}
      <form hidden={!!draft} onSubmit={review}>
        <p className="text-muted-foreground">
          {source(overridden)} · {m.drive_rule_version()} {revision}
        </p>
        <div className="mt-2 grid grid-cols-2 items-end gap-2">
          <div className="col-span-2">
            {required ? (
              <p className="font-medium">{m.drive_enforce()}</p>
            ) : (
              <ChoiceField
                label={m.drive_policy()}
                name="mode"
                wrap
                items={modes.map((value) => ({ value, label: quotaMode(value) }))}
                defaultValue={effective.mode}
              />
            )}
          </div>
          <label className="grid min-w-0 gap-1">
            {m.drive_limit_bytes()}
            <Input
              name="bytes"
              required={required}
              type="number"
              inputMode="numeric"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              defaultValue={effective.limitBytes ?? ''}
            />
          </label>
          <label className="grid min-w-0 gap-1">
            {m.drive_limit_files()}
            <Input
              name="files"
              required={required}
              type="number"
              inputMode="numeric"
              min={0}
              max={2147483647}
              defaultValue={effective.limitFiles ?? ''}
            />
          </label>
        </div>
        {!required && <p className="mt-2 text-muted-foreground">{m.drive_missing_limit()}</p>}
        {command.feedback}
        <ReviewActions
          label={m.drive_policy()}
          close={close}
          restore={target.accountId && overridden ? () => change(null) : undefined}
        />
      </form>
      {draft && (
        <PolicyReview
          stale={result.notice}
          label={m.drive_policy()}
          command={command}
          back={back}
          unchanged={unchanged}
          confirm={() => void command.run('policy', draft, close)}
          rows={[
            [m.drive_charge_source(), source(overridden), source(!!draft.accountId && !!draft.settings)],
            [m.drive_policy(), quotaMode(effective.mode), quotaMode(next.mode)],
            [
              m.drive_limit_bytes(),
              effective.limitBytes ?? m.book_reader_display_none(),
              next.limitBytes ?? m.book_reader_display_none(),
            ],
            [
              m.drive_limit_files(),
              String(effective.limitFiles ?? m.book_reader_display_none()),
              String(next.limitFiles ?? m.book_reader_display_none()),
            ],
          ]}
        />
      )}
    </>
  );
}
