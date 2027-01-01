import type { DiscussionClassificationsPage } from '@rezics/client';
import { readPublicDiscussionLabels } from '../community/realm-community/public-discussion-transport';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { ListTree } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  classificationLabels,
  fullLabel,
  publicClassificationLabels,
} from '../community/realm-community/classification-labels';
import { ClassificationName } from '../community/realm-community/classification-name';
import { useClassificationVisit } from '../community/realm-community/classification-visit';
import { DiscussionChoicePicker, validDiscussionChoices } from '../community/realm-community/discussion-choice-picker';
import { discussionChoices } from '../community/realm-community/discussion-choices';
import { managedHref } from '../community/realm-community/managed-address';
import {
  readManagedClassifications,
  setDiscussionClassification,
  type DiscussionDecision,
} from '../community/realm-community/managed-transport';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from './authoring-departure';

type Context = {
  realmId: string;
  publicRealm: boolean;
  threadId: string;
  openingRevisionId: string;
  isCurrent: () => boolean;
};
type Page = DiscussionClassificationsPage & {
  thread: NonNullable<DiscussionClassificationsPage['thread']>;
  typeLabels: Record<string, string>;
};

export function ThreadClassification({ realmId, publicRealm, threadId, openingRevisionId, isCurrent }: Context) {
  const visit = useClassificationVisit(realmId, {
    publicRealm,
    operation: 'realm.discussion_classifications',
    target: threadId + '/' + openingRevisionId,
    isCurrent,
    readPublic: ({ subject, locale, signal }) =>
      readPublicDiscussionLabels({ data: { realmId, threadId, openingRevisionId, subject, locale }, signal }),
    read: ({ subject, locale, signal }) =>
      readManagedClassifications({ data: { realmId, threadId, subject, locale }, signal }),
  });
  const { enabled, viewer, session, loaded, result } = visit;
  const action = useOperationAdmission('realm.discussion_classifications_set', undefined, true);
  // A failed comparison can unmount the editor. Carry only the proposed
  // choice IDs across recovery for this opening, grant and visit.
  const recovery = useMemo<{ proposal?: Edit }>(
    () => ({}),
    [
      visit.owner,
      visit.state.__TSR_key,
      openingRevisionId,
      enabled,
      result?.kind === 'denied',
      session.state === 'signed-in' ? session.csrfToken : null,
      action,
    ],
  );
  if (!enabled) return null;
  if (loaded.isError || result?.kind === 'unavailable')
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control text-muted-foreground"
        onClick={() => {
          if (visit.current()) void loaded.refetch();
        }}
      >
        {m.rcm_retry()}
      </Button>
    );
  if (result?.kind !== 'ready') return null;
  const { page } = result;
  if ('labels' in page) {
    if (
      !page.labels.length ||
      loaded.isFetching ||
      !visit.resultCurrent() ||
      page.openingRevisionId !== openingRevisionId
    )
      return null;
    return (
      <div data-slot="thread-classification" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {publicClassificationLabels(page).map((item) => (
          <ClassificationLink
            key={item.choiceId}
            href={managedHref('/' + visit.locale + '/realms/' + realmId, { filters: item.choiceId })}
            current={visit.resultCurrent}
            label={item.label}
            approved={item.source === 'approval'}
          />
        ))}
      </div>
    );
  }
  if (!viewer || session.state !== 'signed-in' || !page.fields.length || !page.thread) return null;
  if (page.thread?.openingRevisionId !== openingRevisionId) return null;
  const allowed = action === 'available' && page.thread.filingAs && !!session.csrfToken;
  return (
    <ClassificationEditor
      key={JSON.stringify([visit.owner, visit.state.__TSR_key, openingRevisionId])}
      page={{ ...page, thread: page.thread }}
      locale={visit.locale}
      subject={viewer.subject}
      csrfToken={allowed ? session.csrfToken : null}
      active={!loaded.isFetching && visit.resultCurrent()}
      recovery={recovery}
      observe={async (command) => {
        const fresh = await visit.observePrivate();
        if (fresh?.kind !== 'ready' || fresh.page.coverage !== 'current') return false;
        const current = fresh.page.thread;
        return (
          !!current &&
          current.id === command.threadId &&
          current.openingRevisionId === command.openingRevisionId &&
          current.filingAs === command.filingAs &&
          current.revision > command.revision &&
          current.choices.length === command.choices.length &&
          command.choices.every((id) => current.choices.includes(id))
        );
      }}
      readVersion={visit.readVersion}
      current={visit.resultCurrent}
      sameReader={visit.current}
      reload={() => {
        if (visit.current()) void loaded.refetch();
      }}
    />
  );
}

function ClassificationLink({
  href,
  current,
  label,
  approved,
}: {
  href: string;
  current: () => boolean;
  label: string;
  approved: boolean;
}) {
  const router = useRouter();
  return (
    <a
      href={href}
      className="inline-flex ui-control min-w-0 items-center gap-1.5 text-muted-foreground wrap-anywhere underline-offset-4 hover:underline"
      onClick={(event) => {
        if (!current()) return event.preventDefault();
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
      onAuxClick={(event) => {
        if (!current()) event.preventDefault();
      }}
      onContextMenu={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      <ClassificationName label={label} approved={approved} />
    </a>
  );
}

type Status = 'review' | 'matched' | 'saving' | 'saved' | 'denied' | 'conflict' | 'invalid' | 'unknown' | 'authority';
type Edit = {
  policy: number;
  revision: number;
  filingAs: DiscussionDecision['filingAs'];
  original: string[];
  choices: string[];
};

function ClassificationEditor({
  page,
  locale,
  subject,
  csrfToken,
  active,
  readVersion,
  observe,
  recovery,
  current,
  sameReader,
  reload,
}: {
  page: Page;
  locale: string;
  subject: string;
  csrfToken: string | null;
  active: boolean;
  readVersion: () => number;
  observe: (command: DiscussionDecision) => Promise<boolean>;
  recovery: { proposal?: Edit };
  current: () => boolean;
  sameReader: () => boolean;
  reload: () => void;
}) {
  const { realmId, policyRevision, thread } = page;
  const labels = classificationLabels(page);
  const heading = useId();
  const [edit, change] = useState<Edit | undefined>(recovery.proposal);
  const [status, report] = useState<Status | undefined>(recovery.proposal ? 'conflict' : undefined);
  const [accepted, accept] = useState<number>();
  const [refusedAt, refuse] = useState<number>();
  const opener = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const focus = useRef<'title' | 'opener' | 'notice' | null>(null);
  const pending = useRef<DiscussionDecision | null>(null);
  const running = useRef(false);
  const mounted = useRef(false);
  const choices = edit?.choices ?? thread.choices;
  const dirty =
    !!edit && (choices.length !== thread.choices.length || choices.some((key) => !thread.choices.includes(key)));
  const pendingSave = status === 'unknown' || status === 'saving';
  const conflict =
    status === 'conflict' ||
    (edit &&
      (edit.policy !== policyRevision || edit.revision !== thread.revision || edit.filingAs !== thread.filingAs));
  const stale = accepted !== undefined && thread.revision < accepted;
  // A refused command loses its intent. Only a later admitted read may offer another edit.
  const canEdit = !!csrfToken && (refusedAt === undefined || readVersion() > refusedAt) && page.coverage === 'current';
  const valid = validDiscussionChoices(page, choices);
  const path = `/${locale}/realms/${realmId}`;
  const record = JSON.stringify([subject, realmId, thread.id, thread.openingRevisionId]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A conflict only authorizes a read. Preserve an admissible proposal as
  // a draft against the new baseline and require a new Save to submit it.
  useLayoutEffect(() => {
    if (!active || !edit || status === 'saving' || !current()) return;
    if (edit.filingAs !== thread.filingAs) {
      delete recovery.proposal;
      pending.current = null;
      change(undefined);
      report('authority');
      focus.current = 'notice';
      return;
    }
    if (!conflict || !canEdit || status === 'unknown') return;
    delete recovery.proposal;
    // Only replay local additions and removals into the *proposal*. Copying
    // the whole old selection would silently undo a change in another field.
    const proposed = thread.choices.filter((id) => !edit.original.includes(id) || edit.choices.includes(id));
    for (const id of edit.choices) {
      if (!edit.original.includes(id) && !proposed.includes(id)) proposed.push(id);
    }
    const blocked = discussionChoices(page).blocked(proposed, thread.choices);
    if (!blocked && proposed.length === thread.choices.length && proposed.every((id) => thread.choices.includes(id))) {
      change(undefined);
      report('matched');
    } else {
      change({
        ...edit,
        policy: policyRevision,
        revision: thread.revision,
        original: thread.choices,
        choices: blocked ? thread.choices : proposed,
      });
      report(blocked ? 'invalid' : 'review');
    }
    if (status === 'conflict') focus.current = 'notice';
  }, [active, edit, status, canEdit, conflict, page, thread, policyRevision, recovery, current]);
  useLayoutEffect(() => {
    if (!active || !focus.current || !current()) return;
    const destination =
      focus.current === 'notice' ? notice.current : focus.current === 'title' ? title.current : opener.current;
    if (destination) {
      destination.focus();
      focus.current = null;
    }
  });

  function close() {
    delete recovery.proposal;
    pending.current = null;
    change(undefined);
    report(undefined);
    focus.current = 'opener';
  }
  const { requestDiscard } = useAuthoringDeparture(
    !!edit && (dirty || pendingSave),
    pendingSave,
    record,
    close,
    () => {
      mounted.current = false;
    },
    undefined,
    {
      title: m.rfm_leave(),
      unsaved: m.realm_setup_leave_unsaved(),
      pending: m.rfm_pending(),
      discardTitle: m.realm_appearance_discard_title(),
      discardUnsaved: m.realm_setup_leave_unsaved(),
      discardPending: m.rfm_pending(),
      discardAction: m.realm_appearance_discard(),
    },
  );
  function cancel() {
    if (!current() || running.current) return;
    if (dirty || pendingSave) requestDiscard(close);
    else close();
  }
  async function save() {
    if (
      running.current ||
      !current() ||
      !canEdit ||
      !csrfToken ||
      !edit ||
      (!pending.current && (!dirty || !valid || conflict))
    )
      return;
    const command: DiscussionDecision = pending.current ?? {
      realmId,
      threadId: thread.id,
      subject,
      key: crypto.randomUUID(),
      policyRevision,
      revision: thread.revision,
      openingRevisionId: thread.openingRevisionId,
      filingAs: edit.filingAs,
      choices: [...choices],
    };
    pending.current = command;
    running.current = true;
    report('saving');
    const outcome = await setDiscussionClassification({ data: command, headers: { 'X-CSRF-Token': csrfToken } }).catch(
      () => ({ kind: 'unknown' as const }),
    );
    const matched = outcome.kind === 'unknown' && mounted.current && sameReader() && (await observe(command));
    running.current = false;
    if (!mounted.current || !sameReader()) return;
    if (matched) {
      pending.current = null;
      change(undefined);
      report('matched');
      focus.current = 'notice';
      return;
    }
    if (outcome.kind !== 'unknown') pending.current = null;
    if (outcome.kind === 'conflict') {
      recovery.proposal = edit;
      refuse(readVersion());
      reload();
    } else if (outcome.kind === 'saved' || outcome.kind === 'denied') {
      change(undefined);
      if (outcome.kind === 'saved') accept(outcome.revision);
      else refuse(readVersion());
      reload();
    }
    report(outcome.kind);
    focus.current = 'notice';
  }
  const message =
    status === 'authority'
      ? m.rcm_capacity_changed()
      : status === 'unknown'
        ? m.rfm_unknown()
        : status === 'denied'
          ? m.rcm_change_denied()
          : status === 'saving'
            ? m.realm_shelf_loading()
            : status === 'matched'
              ? m.rcm_already_current()
              : conflict || status === 'review'
                ? m.rcm_changed()
                : stale
                  ? m.realm_shelf_unavailable()
                  : status === 'saved'
                    ? m.rcm_saved()
                    : status === 'invalid'
                      ? m.rfm_invalid()
                      : null;
  if (!active) return null;
  const rules = discussionChoices(page);
  const canOpen =
    canEdit &&
    !edit &&
    page.fields.some((field) =>
      rules
        .operations(thread.choices, field)
        .some(
          (row) =>
            row.replacements.length > 0 || (!row.blocked && !(field.required && field.maximum === 1 && row.checked)),
        ),
    );
  if (!canOpen && !(edit && canEdit) && !thread.choices.length && !message) return null;
  return (
    <div
      data-slot="thread-classification"
      className="min-w-0 space-y-2"
      onKeyDown={(event) => {
        if (edit && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          cancel();
        }
      }}
    >
      {!stale && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {thread.choices.map((key) => {
            const label = labels.get(key);
            if (!label) return null;
            const href = managedHref(path, { filters: key });
            return (
              <ClassificationLink
                key={key}
                href={href}
                current={current}
                label={fullLabel(label)}
                approved={label.field.source === 'approval'}
              />
            );
          })}
          {canOpen ? (
            <Button
              ref={opener}
              type="button"
              variant="outline"
              size="sm"
              className="ui-control"
              onClick={() => {
                if (!current() || !thread.filingAs) return;
                change({
                  policy: policyRevision,
                  revision: thread.revision,
                  filingAs: thread.filingAs,
                  original: thread.choices,
                  choices: thread.choices,
                });
                report(undefined);
                focus.current = 'title';
              }}
            >
              <ListTree aria-hidden className="size-4" />
              {thread.choices.length ? m.rcm_edit() : m.rcm_classify()}
            </Button>
          ) : null}
        </div>
      )}
      {message ? (
        <p role="status" tabIndex={-1} ref={notice} className="max-w-prose text-sm text-muted-foreground">
          {message}
          {stale ? (
            <Button variant="link" onClick={reload}>
              {m.realm_shelf_retry()}
            </Button>
          ) : null}
        </p>
      ) : null}
      {edit && canEdit ? (
        <section aria-labelledby={heading} className="max-w-2xl space-y-4 border-y py-4">
          <h2 tabIndex={-1} id={heading} ref={title} className="font-semibold">
            {m.rfm_title()}
          </h2>
          {!conflict && edit.filingAs === 'delegate' ? (
            <p className="max-w-prose text-sm text-muted-foreground">{m.rcm_delegate_scope()}</p>
          ) : null}
          {!conflict ? (
            <DiscussionChoicePicker
              page={page}
              labels={labels}
              choices={choices}
              disabled={pendingSave}
              onChange={(next) => {
                if (!current() || pending.current) return;
                report(undefined);
                change({ ...edit, choices: next });
              }}
            />
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              className="ui-control"
              disabled={status === 'saving' || (status !== 'unknown' && (!!conflict || !dirty || !valid))}
              onClick={() => void save()}
            >
              {status === 'unknown' ? m.realm_shelf_retry() : m.rcm_save()}
            </Button>
            <Button variant="ghost" type="button" disabled={status === 'saving'} onClick={cancel}>
              {m.action_cancel()}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
