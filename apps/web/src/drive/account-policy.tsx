import type { DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { bytes, Reference, useCommand, useRead, Waiting } from './state';

type Scope = 'account' | 'global';
type Read = 'chargeRule' | 'quotaRule';
type Command = ReturnType<typeof useCommand>;
type Actions = { close: () => void; back: () => void; reload: () => void; command: Command };
export type PolicyEditor<Change> = Actions & { draft: Change | undefined; stage: (change: Change) => void };
type Options<Change> = {
  account: string;
  label: string;
  title: string;
  icon: ReactNode;
  description: string;
  children: (accountId: string | null, editor: PolicyEditor<Change>) => ReactNode;
};

function scopeLabel(value: Scope) {
  return value === 'account' ? m.drive_charge_account() : m.drive_default_policy();
}

export function AccountPolicy<Change>({ account, label, title, icon, description, children }: Options<Change>) {
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const command = useCommand();
  function close() {
    command.report(undefined);
    show(false);
  }
  return (
    <>
      <ToolbarButton
        ref={trigger}
        label={label}
        icon={icon}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => show(true)}
      />
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !command.busy) close();
        }}
        finalFocus={() => trigger.current ?? false}
        title={title}
        description={description}
        closeLabel={m.post_sections_close()}
        className="sm:max-w-2xl"
      >
        {open && (
          <Editor account={account} command={command} close={close}>
            {children}
          </Editor>
        )}
      </ResponsiveDialog>
    </>
  );
}

function Editor<Change>({
  account,
  children,
  command,
  close,
}: Pick<Options<Change>, 'account' | 'children'> & Pick<Actions, 'command' | 'close'>) {
  const [scope, choose] = useState<Scope>('account');
  const [draft, stage] = useState<Change>();
  const [attempt, reload] = useState(0);
  const accountId = scope === 'account' ? account : null;
  const selector = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (draft) {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [draft, command.conflict]);
  function back() {
    stage(undefined);
    command.report(undefined);
    requestAnimationFrame(() => selector.current?.focus());
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      {draft ? (
        <h3 ref={heading} tabIndex={-1} className="font-semibold focus:outline-none">
          {m.facts_review_title()} · {scopeLabel(scope)}
        </h3>
      ) : (
        <ChoiceField<Scope>
          ref={selector}
          label={m.curation_scope()}
          value={scope}
          items={(['account', 'global'] as const).map((value) => ({ value, label: scopeLabel(value) }))}
          onValueChange={(value) => {
            command.report(undefined);
            choose(value);
          }}
          wrap
        />
      )}
      {accountId ? (
        <Reference value={accountId} label={m.drive_scope()} full />
      ) : (
        <p className="text-muted-foreground">{m.drive_charge_global()}</p>
      )}
      <Fragment key={scope + attempt}>
        {children(accountId, {
          command,
          draft,
          stage,
          back,
          close,
          reload: () => {
            back();
            reload((n) => n + 1);
          },
        })}
      </Fragment>
    </div>
  );
}

function revision(rule: DriveResponse[Read]) {
  return 'defaultRevision' in rule
    ? [rule.revision, rule.defaultRevision].join('/')
    : [rule.revision, rule.effectiveRevision, rule.inheritedRevision].join('/');
}

// A focus refresh may update the workspace while the form still holds the old inputs.
export function usePolicyRule<K extends Read>(
  operation: K,
  target: DriveRequest[K],
  { command, reload }: Pick<Actions, 'command' | 'reload'>,
) {
  const result = useRead(operation, target);
  const [initial, capture] = useState<DriveResponse[K]>();
  const current = result.value;
  if (!current || (command.conflict && (command.checking || !result.current)))
    return { notice: <Waiting result={result} /> };
  if (!initial) capture(current);
  const observed = initial ?? current;
  if (command.conflict || revision(current) !== revision(observed))
    return {
      value: current,
      observed,
      notice: (
        <div>
          <p role="alert" className="text-destructive">
            {m.drive_charge_conflict()}
          </p>
          <ToolbarButton label={m.curation_discard_reload()} onClick={reload} />
        </div>
      ),
    };
  return { value: observed };
}

export function ReviewActions({
  label,
  close,
  restore,
}: {
  label: string;
  close: () => void;
  restore: (() => void) | undefined;
}) {
  return (
    <ActionBar
      className="mt-3"
      label={label}
      primary={<ToolbarButton variant="default" type="submit" label={m.facts_review_title()} />}
    >
      <ToolbarButton label={m.action_cancel()} onClick={close} />
      {restore && <ToolbarButton label={m.drive_charge_reset()} onClick={restore} />}
    </ActionBar>
  );
}

// Keep the exact byte count together on narrow displays, below the rounded figure.
function display(value: string | number | undefined) {
  if (typeof value !== 'number') return value;
  return (
    <>
      {bytes(value)}
      {value >= 1024 && <span className="block text-xs">{value} B</span>}
    </>
  );
}

export function PolicyReview({
  label,
  rows,
  unchanged,
  command,
  back,
  confirm,
  stale,
}: Pick<Actions, 'command' | 'back'> & {
  label: string;
  rows: (string | number)[][];
  stale?: ReactNode;
  unchanged: boolean;
  confirm: () => void;
}) {
  return (
    <>
      <table className="w-full table-fixed text-start tabular-nums wrap-anywhere">
        <thead className="text-muted-foreground">
          <tr>
            <th aria-label={label} />
            <th scope="col" className="px-1 py-2 text-start font-medium">
              {stale ? m.access_review_current() : m.collection_review_before()}
            </th>
            <th scope="col" className="ps-1 py-2 text-start font-medium">
              {stale ? m.curation_draft() : m.collection_review_after()}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, left, right]) => (
            <tr key={name} className="border-t align-top">
              <th scope="row" className="py-2 pe-1 text-start font-medium">
                {name}
              </th>
              <td className="px-1 py-2 text-muted-foreground">{display(left)}</td>
              <td className={left === right ? 'py-2 ps-1' : 'py-2 ps-1 font-semibold'}>{display(right)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stale ? (
        <>
          {!command.conflict && command.feedback}
          {stale}
        </>
      ) : (
        <>
          {unchanged ? <p role="status">{m.drive_charge_unchanged()}</p> : command.feedback}
          <ActionBar
            label={label}
            primary={
              <ToolbarButton
                variant="default"
                label={m.contribution_confirm()}
                disabled={command.busy || unchanged}
                onClick={confirm}
              />
            }
          >
            <ToolbarButton label={m.atlas_reader_back()} disabled={command.busy} onClick={back} />
          </ActionBar>
        </>
      )}
    </>
  );
}
