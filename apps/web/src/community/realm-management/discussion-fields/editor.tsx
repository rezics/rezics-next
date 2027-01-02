import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../../threads/authoring-departure';
import { useClassificationRefresh } from '../../realm-community/classification-refresh';
import type { CommunityVisitApplication } from '../../contract/visit';
import { readDiscussionFields, writeDiscussionFields } from './actions';
import { FieldEditor, FieldList, PolicyReview } from './fields';
import {
  availableSubjects,
  disclosedFields,
  matchesCurrentFields,
  fieldIssue,
  newField,
  put,
  recoverFields,
  type Editing,
  type Field,
  type Subject,
} from './policy';
import type { Command, Policy, ReadResult, WriteResult } from './transport';

type Props = {
  active: boolean;
  protectedRealm: boolean;
  isCurrent: () => boolean;
  realmId: string;
  subject: string;
  csrfToken: string;
  coverSrc: CommunityVisitApplication['coverSrc'];
};

function usePolicyRead(
  { active, isCurrent, realmId, subject }: Pick<Props, 'active' | 'isCurrent' | 'realmId' | 'subject'>,
  receive: (result: ReadResult) => void,
) {
  const observe = useEffectEvent(receive);
  useEffect(() => {
    if (!active || !isCurrent()) return;
    const controller = new AbortController();
    function finish(result: ReadResult) {
      if (!controller.signal.aborted && isCurrent()) observe(result);
    }
    const { signal } = controller;
    void nextVisibleRead(signal)
      .then(async () => {
        if (signal.aborted || !isCurrent()) return;
        finish(await readDiscussionFields({ data: { realmId, subject }, signal }));
      })
      .catch(() => finish({ kind: 'unavailable' }));
    return () => controller.abort();
  }, [active, isCurrent, realmId, subject]);
}

export function DiscussionFieldsEditor(props: Props) {
  const { active } = props;
  const [read, setRead] = useState<ReadResult>();
  const [renewal, setRenewal] = useState<'checking' | 'unavailable'>();
  const checking = renewal === 'checking';
  const [generation, replaceDraft] = useState(0);
  const protectedPolicy = props.protectedRealm && read?.kind === 'ready';
  // Retain a manager's draft only across a renewed disclosure of the same policy.
  useClassificationRefresh(protectedPolicy && active, () => setRenewal('checking'));
  useLayoutEffect(() => {
    if (protectedPolicy && !active) setRenewal('checking');
  }, [active, protectedPolicy]);
  const [accepted, setAccepted] = useState<number>();
  const status = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (active && accepted !== undefined) status.current?.focus();
  }, [accepted, active]);
  usePolicyRead({ ...props, active: active && (!read || checking) }, (result) => {
    if (checking && read?.kind === 'ready' && result.kind === 'unavailable') return setRenewal('unavailable');
    setRenewal(undefined);
    if (result.kind === 'ready' && accepted !== undefined && result.policy.policyRevision < accepted)
      return setRead({ kind: 'unavailable' });
    if (
      checking &&
      read?.kind === 'ready' &&
      result.kind === 'ready' &&
      JSON.stringify(read.policy) !== JSON.stringify(result.policy)
    )
      replaceDraft((value) => value + 1);
    setRead(result);
  });

  // A receipt confirms the write, but only a fresh read contains the server-bound option IDs.
  function reload(revision?: number) {
    setAccepted(revision);
    setRead(undefined);
  }

  return (
    <>
      {accepted !== undefined && read?.kind !== 'denied' && (
        <p role="status" ref={status} tabIndex={-1}>
          {m.rfm_saved()}
        </p>
      )}
      {!read || checking ? (
        <p role="status">{m.rw_realm_checking()}</p>
      ) : renewal === 'unavailable' || read.kind !== 'ready' ? (
        <div className="space-y-3">
          <p role="status">{read.kind === 'denied' ? m.access_denied() : m.rfm_unavailable()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => (read.kind === 'ready' ? setRenewal('checking') : setRead(undefined))}
          >
            {m.status_retry()}
          </Button>
        </div>
      ) : null}
      {read?.kind === 'ready' && (
        <div hidden={!!renewal} inert={!!renewal}>
          {props.protectedRealm && (
            <p className="mb-3 text-sm text-muted-foreground">{m.realm_setup_protected_create_hint()}</p>
          )}
          <Draft
            key={generation}
            {...props}
            active={active && !renewal}
            policy={read.policy}
            reload={reload}
            clearReceipt={() => setAccepted(undefined)}
            observe={setRead}
          />
        </div>
      )}
    </>
  );
}

type DraftProps = Props & {
  clearReceipt: () => void;
  policy: Policy;
  reload: (revision?: number) => void;
  observe: (read: ReadResult) => void;
};

function Draft({
  policy,
  clearReceipt,
  realmId,
  subject,
  active,
  isCurrent,
  csrfToken,
  coverSrc,
  observe,
  reload,
}: DraftProps) {
  const [fields, setFields] = useState<Field[]>(policy.fields);
  const [subjects, setSubjects] = useState(() => availableSubjects(policy));
  const [editing, setEditing] = useState<Editing>();
  const [review, setReview] = useState(false);
  const [result, setResult] = useState<
    'saving' | 'unknown' | 'invalid' | 'conflict' | 'recovered' | 'unconfirmed' | 'matched'
  >();
  const [recovery, setRecovery] = useState<'checking' | 'unavailable' | 'checked'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const container = useRef<HTMLElement>(null);
  const nextFocus = useRef<string | undefined>(undefined);
  const pending = useRef<Command | null>(null);
  const writing = useRef(false);
  const mounted = useRef(false);
  const changed = JSON.stringify(fields) !== JSON.stringify(policy.fields);
  const valid = !fields.some((field) => fieldIssue(field, fields));
  const unresolved = result === 'unknown' || result === 'saving' || result === 'unconfirmed';
  const dirty = changed || (!!editing && (!!editing.option || editing.field !== editing.original));

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    const target = nextFocus.current;
    if (!target) return;
    nextFocus.current = undefined;
    if (!active) return;
    const button = container.current?.querySelector<HTMLButtonElement>(
      `[data-field-opener="${target}"]:not(:disabled)`,
    );
    (button ?? heading.current)?.focus();
  });
  usePolicyRead({ active: active && recovery === 'checking', isCurrent, realmId, subject }, (read) => {
    if (!mounted.current || recovery !== 'checking') return;
    nextFocus.current = 'status';
    if (read.kind === 'denied') return observe(read);
    if (read.kind !== 'ready') return setRecovery('unavailable');
    if (read.policy.policyRevision < policy.policyRevision) return setRecovery('unavailable');
    const repaired = recoverFields(fields, policy.policyRevision, read.policy);
    const matching = matchesCurrentFields(policy.fields, fields, read.policy.fields);
    // Replace the baseline too. Discard and removal review must use the current disclosure.
    observe(read);
    setSubjects(availableSubjects(read.policy));
    if (matching) {
      pending.current = null;
      setFields(read.policy.fields);
      setReview(false);
      setResult('matched');
      setRecovery(undefined);
      return;
    }
    setFields(repaired ?? disclosedFields(fields, read.policy));
    if (result || !repaired) {
      // Only a current same-revision request can be explicitly retried.
      if (result === 'unknown' && (!repaired || repaired.some((field) => fieldIssue(field, repaired))))
        setResult('unconfirmed');
      if (!result) setResult('conflict');
      setRecovery('checked');
      return;
    }
    setReview(false);
    setResult('recovered');
    setRecovery(undefined);
  });

  function discard() {
    if (recovery && recovery !== 'checked') return reload();
    pending.current = null;
    setRecovery(undefined);
    setSubjects(availableSubjects(policy));
    setFields(policy.fields);
    setReview(false);
    setEditing(undefined);
    setResult(undefined);
    nextFocus.current = 'title';
  }
  const { requestDiscard } = useAuthoringDeparture(
    dirty,
    unresolved,
    JSON.stringify([subject, realmId, policy.policyRevision]),
    discard,
    () => {
      mounted.current = false;
    },
    undefined,
    {
      title: m.rfm_leave(),
      unsaved: m.realm_setup_leave_unsaved(),
      pending: result === 'unconfirmed' ? m.rfm_unconfirmed() : m.rfm_pending(),
      discardPending: m.rfm_unconfirmed(),
      discardTitle: m.realm_appearance_discard_title(),
      discardUnsaved: m.realm_setup_leave_unsaved(),
      discardAction: m.realm_appearance_discard(),
    },
  );

  function edit(next: Editing, chosen?: Subject) {
    if (!active || !isCurrent()) return;
    if (!editing) clearReceipt();
    if (editing?.option && !next.option)
      nextFocus.current = next.field.options.some((item) => item.id === editing.option?.id)
        ? editing.option.id
        : 'option';
    else if (!editing || (!editing.option && next.option)) nextFocus.current = 'title';
    if (chosen) {
      // Keep labels for review and cancellation without accumulating earlier searches.
      const referenced = [...policy.fields, ...fields, next.field].flatMap((field) =>
        field.options.map((item) => item.subjectId),
      );
      setSubjects(
        put(
          subjects.filter((item) => referenced.includes(item.id)),
          chosen,
        ),
      );
    }
    setEditing(next);
  }

  async function save() {
    if (
      !active ||
      !mounted.current ||
      !isCurrent() ||
      writing.current ||
      (recovery && !(recovery === 'checked' && result === 'unknown')) ||
      !review ||
      !changed ||
      !valid ||
      result === 'conflict'
    )
      return;
    const retrying = !!pending.current;
    const command = pending.current ?? {
      realmId,
      subject,
      policyRevision: policy.policyRevision,
      fields,
      key: crypto.randomUUID(),
    };
    pending.current = command;
    writing.current = true;
    setRecovery(undefined);
    setResult('saving');
    let outcome: WriteResult;
    try {
      outcome = await writeDiscussionFields({ data: command, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      outcome = { kind: 'unknown' };
    }
    if (!mounted.current || !isCurrent()) return;
    writing.current = false;
    if (outcome.kind === 'denied') return observe({ kind: 'denied' });
    if (outcome.kind === 'saved') return reload(outcome.revision);
    if (outcome.kind !== 'unknown') pending.current = null;
    nextFocus.current = 'status';
    if (outcome.kind === 'invalid') {
      setResult('invalid');
      return setReview(false);
    }
    // A refused replay cannot establish whether the earlier write took effect.
    setResult(outcome.kind === 'concealed' ? (retrying ? 'unconfirmed' : undefined) : outcome.kind);
    setRecovery('checking');
  }

  if (recovery) {
    return (
      <section ref={container} className="space-y-3">
        <p tabIndex={-1} data-field-opener="status" role="status">
          {recovery === 'checking'
            ? m.rw_realm_checking()
            : recovery === 'unavailable'
              ? m.rfm_unavailable()
              : result === 'conflict'
                ? m.rfm_changed()
                : result === 'unknown'
                  ? m.rfm_unknown()
                  : m.rfm_unconfirmed()}
        </p>
        {recovery === 'checked' && (
          <>
            <details>
              <summary className="ui-touch-target cursor-pointer py-2 font-medium">
                <h2 className="inline">{m.realm_appearance_draft()}</h2>
              </summary>
              {!fields.length && <p>{m.rfm_usage({ fields: 0, options: 0 })}</p>}
              <PolicyReview before={[]} fields={fields} subjects={subjects} />
            </details>
            <h2 className="font-semibold">{m.realm_appearance_current()}</h2>
            <PolicyReview before={[]} fields={policy.fields} subjects={subjects} />
            {!policy.fields.length && <p>{m.rfm_usage({ fields: 0, options: 0 })}</p>}
          </>
        )}
        {recovery !== 'checking' && (
          <div className="flex flex-wrap gap-2">
            {recovery === 'unavailable' ? (
              <Button
                type="button"
                className="ui-control"
                onClick={() => {
                  nextFocus.current = 'status';
                  setRecovery('checking');
                }}
              >
                {m.status_retry()}
              </Button>
            ) : result === 'unknown' ? (
              <Button type="button" className="ui-control" onClick={() => void save()}>
                {m.realm_appearance_retry()}
              </Button>
            ) : null}
            <Button type="button" variant="outline" className="ui-control" onClick={() => requestDiscard(discard)}>
              {recovery === 'checked' ? m.realm_appearance_discard() : m.rfm_reload()}
            </Button>
          </div>
        )}
      </section>
    );
  }

  const title = review
    ? m.rfm_review()
    : editing?.option
      ? editing.field.name || m.rfm_options()
      : editing
        ? (editing.original?.name ?? m.rfm_add_field())
        : m.changes_fields();
  return (
    <section ref={container} className="min-w-0 space-y-4">
      <h2 ref={heading} tabIndex={-1} className={editing || review ? 'text-lg font-semibold outline-none' : 'sr-only'}>
        {title}
      </h2>
      {editing ? (
        <FieldEditor
          editing={editing}
          before={policy.fields}
          fields={fields}
          subjects={subjects}
          coverSrc={coverSrc}
          active={active}
          update={edit}
          remove={() => {
            setFields(fields.filter((item) => item.id !== editing.field.id));
            setEditing(undefined);
            setResult(undefined);
            nextFocus.current = 'new';
          }}
          finish={(field) => {
            if (field) setFields(put(fields, field));
            nextFocus.current = field?.id ?? editing.original?.id ?? 'new';
            setEditing(undefined);
            setResult(undefined);
          }}
        />
      ) : (
        <>
          {(result === 'recovered' || result === 'matched') && (
            <p tabIndex={-1} data-field-opener="status" role="status" className="text-sm">
              {result === 'matched' ? m.realm_appearance_matches() : m.rfm_recovered()}
            </p>
          )}
          {review ? (
            <PolicyReview before={policy.fields} fields={fields} subjects={subjects} />
          ) : (
            <FieldList
              before={policy.fields}
              fields={fields}
              subjects={subjects}
              edit={(field) => edit(field ? { field, original: field } : { field: newField() })}
            />
          )}
          {(result === 'invalid' || result === 'saving') && (
            <p tabIndex={-1} data-field-opener="status" role="status" className="text-sm">
              {result === 'invalid' ? m.rfm_invalid() : m.realm_appearance_saving()}
            </p>
          )}
          {changed && (
            <div className="flex flex-wrap gap-2">
              {review ? (
                <>
                  <Button
                    type="button"
                    disabled={result === 'saving'}
                    className="ui-control"
                    onClick={() => void save()}
                  >
                    {m.rfm_confirm()}
                  </Button>
                  {!unresolved && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={() => {
                        setReview(false);
                        nextFocus.current = 'review';
                      }}
                    >
                      {m.rfm_back()}
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  type="button"
                  className="ui-control"
                  data-field-opener="review"
                  disabled={!valid}
                  onClick={() => {
                    setResult(undefined);
                    setReview(true);
                    nextFocus.current = 'title';
                  }}
                >
                  {m.rfm_review()}
                </Button>
              )}
              {!unresolved && !review && (
                <Button type="button" variant="outline" className="ui-control" onClick={() => requestDiscard(discard)}>
                  {m.realm_appearance_discard()}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
