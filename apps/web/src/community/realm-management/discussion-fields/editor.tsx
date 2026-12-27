import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../../threads/authoring-departure';
import { useClassificationRefresh } from '../../realm-community/classification-refresh';
import type { CommunityVisitApplication } from '../../contract/visit';
import { readDiscussionFields, writeDiscussionFields } from './actions';
import { FieldEditor, FieldList, PolicyReview } from './fields';
import {
  availableSubjects,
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
    void readDiscussionFields({ data: { realmId, subject }, signal: controller.signal }).then(finish, () =>
      finish({ kind: 'unavailable' }),
    );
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
  const [result, setResult] = useState<'saving' | 'unknown' | 'invalid' | 'conflict' | 'recovered'>();
  const [recovery, setRecovery] = useState<'checking' | 'unavailable' | 'stale' | 'uncertain'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const container = useRef<HTMLElement>(null);
  const nextFocus = useRef<string | undefined>(undefined);
  const pending = useRef<Command | null>(null);
  const writing = useRef(false);
  const mounted = useRef(false);
  const changed = JSON.stringify(fields) !== JSON.stringify(policy.fields);
  const valid = !fields.some((field) => fieldIssue(field, fields));
  const unresolved = result === 'unknown' || result === 'saving' || recovery === 'uncertain';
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
    const repaired = recoverFields(fields, policy.policyRevision, read.policy);
    if (!repaired) return setRecovery('stale');
    // Replace the baseline too. Discard and removal review must use the same current disclosure.
    observe(read);
    setFields(repaired);
    setSubjects(availableSubjects(read.policy));
    setReview(false);
    setResult('recovered');
    setRecovery(undefined);
  });

  function discard() {
    if (recovery || result === 'conflict') return reload();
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
      pending: recovery === 'uncertain' ? m.rfm_unconfirmed() : m.rfm_pending(),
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
      recovery ||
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
    if (outcome.kind === 'concealed') {
      // A refused replay cannot establish whether the earlier write took effect.
      setResult(undefined);
      return setRecovery(retrying ? 'uncertain' : 'checking');
    }
    setResult(outcome.kind);
    if (outcome.kind === 'invalid') setReview(false);
  }

  if (recovery) {
    return (
      <section ref={container} className="space-y-3">
        <p tabIndex={-1} data-field-opener="status" role="status">
          {recovery === 'checking'
            ? m.rw_realm_checking()
            : recovery === 'stale'
              ? m.rfm_conflict()
              : recovery === 'uncertain'
                ? m.rfm_unconfirmed()
                : m.rfm_unavailable()}
        </p>
        {recovery !== 'checking' && (
          <div className="flex flex-wrap gap-2">
            {recovery === 'unavailable' && (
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
            )}
            <Button type="button" variant="outline" className="ui-control" onClick={() => requestDiscard(discard)}>
              {m.rfm_reload()}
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
          {result === 'recovered' && (
            <p tabIndex={-1} data-field-opener="status" role="status" className="text-sm">
              {m.rfm_recovered()}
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
          {result && result !== 'recovered' && (
            <p tabIndex={-1} data-field-opener="status" role="status" className="text-sm">
              {result === 'unknown'
                ? m.rfm_unknown()
                : result === 'invalid'
                  ? m.rfm_invalid()
                  : result === 'conflict'
                    ? m.rfm_conflict()
                    : m.realm_appearance_saving()}
            </p>
          )}
          {changed && (
            <div className="flex flex-wrap gap-2">
              {review ? (
                <>
                  {result !== 'conflict' && (
                    <Button
                      type="button"
                      disabled={result === 'saving'}
                      className="ui-control"
                      onClick={() => void save()}
                    >
                      {result === 'unknown' ? m.realm_appearance_retry() : m.rfm_confirm()}
                    </Button>
                  )}
                  {!unresolved && result !== 'conflict' && (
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
              {!unresolved && (!review || result === 'conflict') && (
                <Button type="button" variant="outline" className="ui-control" onClick={() => requestDiscard(discard)}>
                  {result === 'conflict' ? m.rfm_reload() : m.realm_appearance_discard()}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
