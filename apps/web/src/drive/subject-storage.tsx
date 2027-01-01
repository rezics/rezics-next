import type { DriveRequest, SubjectCapacity } from '@rezics/operations/drive';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Settings2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { size } from '../studio/video/format';
import { Reference, useCommand, useDrive, useRead, Waiting } from './state';

type Policy = DriveRequest['subjectPolicy'];
type Limits = NonNullable<Policy['settings']>;
type Purpose = Limits['purposes'][number];
type Target = 'subject' | 'type' | 'reset';
type Props = { current: boolean; subject: SubjectCapacity; title: string | undefined };

/** Keep the allowance and every per-file limit in the same units as Studio's upload checks. */
export function subjectBytes(count: number) {
  return size(count, getLocale());
}

export function purposeLabel(value: Purpose['purpose']) {
  return {
    cover: m.subject_cover,
    screenshot: m.subject_gallery_screenshot,
    trailer: m.work_role_trailer,
    gameplay: m.work_role_gameplay,
  }[value]();
}
function typeLabel(value: Policy['subjectType']) {
  return { 'schema:VideoGame': m.work_franchise_kind_game }[value]();
}
function targetLabel(value: Target) {
  return { subject: m.drive_subject_only, type: m.drive_subject_default, reset: m.drive_subject_reset }[value]();
}
function disabled(limits: Limits, row: Purpose) {
  return !limits.limitBytes || !row.limitBytes || !row.limitFiles || !row.maxFileBytes;
}

export function SubjectStorage({ subject, title, current }: Props) {
  const { can } = useDrive();
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const command = useCommand();
  const available = subject.limitBytes - subject.usedBytes - subject.reservedBytes;
  return (
    <section className="grid gap-3 text-sm">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-10">
        {[
          [m.drive_available(), subjectBytes(Math.max(0, available))],
          [m.drive_used(), subjectBytes(subject.usedBytes)],
          [m.drive_reserved(), subjectBytes(subject.reservedBytes)],
          [m.drive_display_limit(), subjectBytes(subject.limitBytes)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
      {available <= 0 && (
        <p className="text-destructive">{subject.limitBytes ? m.drive_warning() : m.curation_review_no()}</p>
      )}
      <p className="text-muted-foreground">{m.drive_display_help()}</p>
      <div>
        {can('admin') && (
          <ActionBar
            label={m.drive_policy()}
            context={
              <h2 className="font-medium">
                {typeLabel(subject.subjectType)} · {targetLabel(subject.overridden ? 'subject' : 'type')}
              </h2>
            }
          >
            <ToolbarButton
              label={m.drive_policy()}
              icon={<Settings2 />}
              aria-haspopup="dialog"
              aria-expanded={open}
              ref={trigger}
              onClick={() => {
                command.report(undefined);
                show(true);
              }}
            />
          </ActionBar>
        )}
        <ul className="mt-1 divide-y border-y">
          {subject.purposes.map((row) => (
            <li
              className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 py-2 tabular-nums sm:grid-cols-[1fr_1fr_1.3fr_1fr]"
              key={row.purpose}
            >
              <span className="font-medium">
                {purposeLabel(row.purpose)}
                {disabled(subject, row) && (
                  <span className="ms-2 text-xs text-muted-foreground">{m.curation_review_no()}</span>
                )}
              </span>
              <span className="text-end sm:order-last">
                {subjectBytes(row.usedBytes)}{' '}
                <span className="text-muted-foreground">/ {subjectBytes(row.limitBytes)}</span>
              </span>
              <span className="text-xs text-muted-foreground sm:text-end sm:text-sm">
                {m.drive_count()} · {row.files} / {row.limitFiles}
              </span>
              <span className="text-end text-xs text-muted-foreground sm:text-sm">
                {m.drive_file_max()} · {subjectBytes(row.maxFileBytes)}
              </span>
              {(row.reservedBytes > 0 || row.reservedFiles > 0) && (
                <span className="col-span-full text-xs text-muted-foreground sm:order-last sm:text-end">
                  {m.drive_reserved()} · {subjectBytes(row.reservedBytes)} · {m.drive_count()} · {row.reservedFiles}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {can('admin') && (
        <ResponsiveDialog
          open={open}
          onOpenChange={(next) => {
            if (!command.busy) show(next);
          }}
          title={m.drive_policy()}
          description={
            <>
              {typeLabel(subject.subjectType)}
              {title && (
                <>
                  {' '}
                  · <bdi>{title}</bdi>
                </>
              )}
            </>
          }
          closeLabel={m.post_sections_close()}
          finalFocus={() => trigger.current ?? false}
          className="sm:max-w-2xl"
        >
          {open && <PolicyEditor current={current} subject={subject} command={command} close={() => show(false)} />}
        </ResponsiveDialog>
      )}
    </section>
  );
}

function LimitInput({
  label,
  name,
  value,
  max = Number.MAX_SAFE_INTEGER,
}: {
  label: string;
  name: string;
  value: number;
  max?: number;
}) {
  return (
    <label className="grid min-w-0 content-end gap-1 text-sm">
      {label}
      <Input name={name} type="number" inputMode="numeric" required min={0} max={max} defaultValue={value} />
    </label>
  );
}

function LimitFields({ limits }: { limits: Limits }) {
  return (
    <div className="grid gap-3">
      <LimitInput label={m.drive_display_limit() + ' (B)'} name="limit" value={limits.limitBytes} />
      {limits.purposes.map((row) => (
        <fieldset key={row.purpose} className="min-w-0 border-t pt-1">
          <legend className="pe-2 font-medium">{purposeLabel(row.purpose)}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <LimitInput label={m.drive_limit_bytes()} name={row.purpose + '-bytes'} value={row.limitBytes} />
            <LimitInput label={m.drive_file_max() + ' (B)'} name={row.purpose + '-max'} value={row.maxFileBytes} />
            <LimitInput
              label={m.drive_limit_files()}
              name={row.purpose + '-files'}
              value={row.limitFiles}
              max={2147483647}
            />
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function Preview({ limits }: { limits: Limits }) {
  const exact = (n: number) => subjectBytes(n) + (n >= 1000 ? ' (' + n + ' B)' : '');
  return (
    <div className="grid gap-2 tabular-nums">
      <p>
        {m.drive_display_limit()} · <strong>{exact(limits.limitBytes)}</strong>
      </p>
      <ul className="divide-y border-y">
        {limits.purposes.map((row) => (
          <li key={row.purpose} className="grid gap-1 py-2">
            <p className="flex flex-wrap justify-between gap-x-3">
              <strong>
                {purposeLabel(row.purpose)}
                {disabled(limits, row) && ' · ' + m.curation_review_no()}
              </strong>
              <span>{exact(row.limitBytes)}</span>
            </p>
            <p className="flex flex-wrap justify-between gap-x-3 text-muted-foreground">
              <span>
                {m.drive_limit_files()} · {row.limitFiles}
              </span>
              <span>
                {m.drive_file_max()} · {exact(row.maxFileBytes)}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PolicyEditor({
  current,
  subject,
  command,
  close,
}: {
  current: boolean;
  subject: SubjectCapacity;
  command: ReturnType<typeof useCommand>;
  close: () => void;
}) {
  const [observed, observe] = useState(subject);
  const { refresh } = useDrive();
  const [target, choose] = useState<Target>('subject');
  const [reviewed, stage] = useState<{ command: Policy; limits: Limits }>();
  const draft = reviewed?.command;
  const { subjectType, subjectId } = observed;
  const defaults = useRead('subjectRules', target === 'subject' ? null : { subjectType });
  const limits = target === 'subject' ? observed : defaults.value;
  const stale =
    command.conflict ||
    observed.subjectType !== subject.subjectType ||
    observed.revision !== subject.revision ||
    observed.defaultRevision !== subject.defaultRevision ||
    (defaults.value && defaults.value.revision !== observed.defaultRevision);
  const pending = command.checking || !current || (target !== 'subject' && !defaults.current);
  const changedDefault =
    target !== 'subject' && !!defaults.value && defaults.value.revision !== subject.defaultRevision;
  const [rechecked, mark] = useState<SubjectCapacity>();
  const check = !pending && changedDefault && observed !== rechecked;
  useVisibleRead(observed, check ? 0 : null, () => {
    mark(observed);
    refresh();
  });
  const latest = target === 'type' ? defaults.value : subject;
  const targets: Target[] = subject.overridden ? ['subject', 'type', 'reset'] : ['subject', 'type'];
  const scope = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (draft) {
      preview.current?.focus();
      preview.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [draft, command.conflict]);
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!limits || stale) return;
    const data = new FormData(event.currentTarget);
    const input = (key: string) => Number(data.get(key));
    stage({
      limits,
      command: {
        subjectType,
        subjectId: target === 'type' ? null : subjectId,
        expectedRevision: target === 'type' ? limits.revision : observed.revision,
        expectedDefaultRevision: observed.defaultRevision,
        settings:
          target === 'reset'
            ? null
            : {
                limitBytes: input('limit'),
                purposes: limits.purposes.map(({ purpose }) => ({
                  purpose,
                  limitBytes: input(purpose + '-bytes'),
                  maxFileBytes: input(purpose + '-max'),
                  limitFiles: input(purpose + '-files'),
                })),
              },
      },
    });
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      {draft ? (
        <h3 ref={preview} tabIndex={-1} className="font-semibold focus:outline-none">
          {m.facts_review_title()} · {targetLabel(target)} · {typeLabel(subjectType)}
        </h3>
      ) : (
        <ChoiceField
          ref={scope}
          label={m.curation_scope()}
          items={targets.map((value) => ({ value, label: targetLabel(value) }))}
          value={target}
          onValueChange={choose}
          wrap
        />
      )}
      {target === 'type' ? (
        <p>{m.drive_subject_effect()}</p>
      ) : (
        <Reference value={subjectId} label={m.creator_editions_subject()} full />
      )}
      <p className="text-muted-foreground">{m.drive_subject_zero()}</p>
      {stale ? (
        <div>
          {!command.conflict && command.feedback}
          {pending || check ? (
            <p role="status">{m.candidate_loading()}</p>
          ) : target !== 'subject' && !defaults.value ? (
            <Waiting result={defaults} />
          ) : changedDefault ? (
            <Waiting result={{ issue: m.drive_charge_conflict(), retry: refresh }} />
          ) : (
            <>
              <p className="text-destructive" role="alert">
                {m.drive_charge_conflict()}
              </p>
              {latest && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <section>
                    <h4 className="font-semibold">{m.access_review_current()}</h4>
                    <Preview limits={latest} />
                  </section>
                  {reviewed && (
                    <section>
                      <h4 className="font-semibold">{m.curation_draft()}</h4>
                      <Preview limits={reviewed.command.settings ?? reviewed.limits} />
                    </section>
                  )}
                </div>
              )}
              <ToolbarButton
                label={m.curation_discard_reload()}
                onClick={() => {
                  observe(subject);
                  stage(undefined);
                  command.report(undefined);
                  if (!targets.includes(target)) choose('subject');
                  requestAnimationFrame(() => scope.current?.focus());
                }}
              />
            </>
          )}
        </div>
      ) : !limits ? (
        <Waiting result={defaults} />
      ) : (
        <>
          <form hidden={!!draft} onSubmit={review}>
            {target === 'reset' ? (
              <Preview limits={limits} />
            ) : (
              <LimitFields key={target + limits.revision} limits={limits} />
            )}
            <ActionBar
              className="mt-4"
              label={m.drive_policy()}
              primary={<ToolbarButton type="submit" variant="default" label={m.facts_review_title()} />}
            >
              <ToolbarButton label={m.action_cancel()} onClick={close} />
            </ActionBar>
          </form>
          {reviewed && (
            <>
              <Preview limits={reviewed.command.settings ?? reviewed.limits} />
              {command.feedback}
              <ActionBar
                label={m.drive_policy()}
                primary={
                  <ToolbarButton
                    variant="default"
                    label={m.contribution_confirm()}
                    disabled={command.busy}
                    onClick={() => void command.run('subjectPolicy', reviewed.command, close)}
                  />
                }
              >
                <ToolbarButton
                  label={m.atlas_reader_back()}
                  disabled={command.busy}
                  onClick={() => {
                    stage(undefined);
                    command.report(undefined);
                    requestAnimationFrame(() => scope.current?.focus());
                  }}
                />
              </ActionBar>
            </>
          )}
        </>
      )}
    </div>
  );
}
