import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { DocumentSnapshot, SubjectBoard } from '@rezics/document';
import { boardTemplate, citeTemplate } from './application';
import type { TemplateDetail, TemplateSource } from '@rezics/document/template-library';
import { prepareTemplate } from '@rezics/document/templates';
import type { EditorExtensionTools } from '@rezics/editor';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, FilePlus2, Plus, Save } from 'lucide-react';
import { lazy, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { boardInput } from '../threads/subject-boards/editor-input';
import { detailHref } from './address';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { readTemplate, TemplateError } from './api';
import { TemplateInfo } from './common';
import { TemplatePicker } from './gallery';
import { TemplateFill } from './insert-fill';
import { transferAnswers } from './answer-transfer';
import { actionClass, ReadFailure, TemplateBoundary, templateReads, useTemplateVisit, useTemplateWrite } from './visit';

export { TemplateFill } from './insert-fill';
const Editor = lazy(() => import('./editor').then(({ TemplateEditor }) => ({ default: TemplateEditor })));

type Inputs = Record<string, unknown>;
type UseProps = TemplateSource & { inputs: Inputs; ready: boolean; transferring: RefObject<boolean> };

export const answerMessages = () => ({
  title: m.tpl_post_answer_leave(),
  unsaved: m.tpl_post_answer_loss(),
  pending: m.thread_authoring_leave_pending(),
  discardTitle: m.tpl_post_answer_discard(),
  discardAction: m.tpl_post_discard(),
  discardUnsaved: m.tpl_post_answer_cancel(),
});

/** The destination requires its own admission. This action never publishes, saves or appends a Post. */
export function TemplateUse({ id, revision, inputs, ready, transferring }: UseProps) {
  const visit = useTemplateVisit();
  const client = useQueryClient();
  const router = useRouter();
  const [error, fail] = useState(false);
  const [pending, setPending] = useState(false);
  if (!visit.signedIn)
    return (
      <a
        href={websiteSignInHref(detailHref(getLocale(), id, revision))}
        className={buttonVariants({ className: actionClass })}
      >
        {m.account_sign_in()}
      </a>
    );
  if (!visit.writable) return null;
  async function start() {
    if (!visit.current() || pending || !ready || transferring.current) return;
    setPending(true);
    fail(false);
    const retire = transferAnswers(client, { source: { id, revision }, inputs });
    if (!retire) {
      setPending(false);
      fail(true);
      return;
    }
    transferring.current = true;
    try {
      await router.navigate({
        to: '/discussions/new/$placeId',
        params: { placeId: PAGE_GLOBAL_CONTEXT },
        hash: 'template=' + id + '.' + revision,
      });
    } catch {
      retire();
      if (visit.current()) fail(true);
    } finally {
      transferring.current = false;
      if (visit.current()) setPending(false);
    }
  }
  return (
    <div>
      <Button type="button" className={actionClass} disabled={!ready || pending} onClick={() => void start()}>
        <FilePlus2 aria-hidden />
        {m.tpl_post_new()}
      </Button>
      {error ? <p role="alert">{m.board_start_unavailable()}</p> : null}
    </div>
  );
}

/** The discard prompt can still own focus while the replacement finishes loading. */
function useReplacementFocus<T extends HTMLElement>(ref: RefObject<T | null>, active: boolean) {
  useLayoutEffect(() => {
    const target = ref.current;
    if (!target || !active) return;
    const document = target.ownerDocument;
    const prompt = document.activeElement?.closest('[role="alertdialog"]');
    const focus = () => {
      if (document.activeElement === document.body || document.activeElement === target.closest('[role="dialog"]'))
        target.focus();
    };
    if (!prompt) {
      focus();
      return;
    }
    const observer = new MutationObserver(() => {
      if (prompt.isConnected) return;
      observer.disconnect();
      focus();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ref, active]);
}

type Insertion = { tools: EditorExtensionTools; close: () => void; initial?: Inputs | undefined };

type AnswerReference = { revision: number; text: string };
type RevisionChoice = {
  choose: (revision: number) => void;
  keep: ((revision: number) => void) | undefined;
};

/** Only writer-supplied values survive a refused read. No field keys, prompts, defaults or Subject lookups. */
function answerText(answers: Inputs | undefined) {
  return Object.values(answers ?? {})
    .map((answer) => (Array.isArray(answer) ? answer.join('\n') : answer))
    .filter((value): value is string => typeof value === 'string' && !!value.trim())
    .join('\n\n');
}

function Reference({ reference }: { reference: AnswerReference }) {
  const label = m.tpl_post_reference({ revision: reference.revision });
  return (
    <details open className="min-w-0 text-sm">
      <NativeDisclosureSummary className="cursor-pointer font-medium">{label}</NativeDisclosureSummary>
      <p className="my-1 text-muted-foreground">{m.tpl_post_reference_help()}</p>
      <Textarea
        className="max-h-[18dvh] min-h-0 rounded-none border-0 border-s-2 border-muted-foreground/50 bg-transparent py-1 dark:bg-transparent"
        aria-label={label}
        value={reference.text}
        readOnly
        onFocus={(event) => event.currentTarget.select()}
      />
    </details>
  );
}

function FillVersion({
  detail,
  tools,
  close,
  initial,
  choose,
  keep,
  reference,
  previous,
  onInputs,
  transferred,
  search,
  saving,
}: Insertion &
  RevisionChoice & {
    detail: TemplateDetail;
    reference: AnswerReference | undefined;
    onInputs: (next: Inputs) => void;
    transferred: boolean;
    search: () => void;
    saving: RefObject<boolean>;
    previous: number;
  }) {
  const visit = useTemplateVisit();
  const command = useTemplateWrite();
  const visible = detail.visibility === 'public' && detail.published === detail.revision;
  const [cite, setCite] = useState(visible && !reference);
  const inputs = initial ?? {};
  const [confirming, confirm] = useState(transferred && !!initial);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    saving.current = command.busy;
    return () => {
      saving.current = false;
    };
  }, [saving, command.busy]);
  useReplacementFocus(heading, true);
  const [preview, show] = useState<DocumentSnapshot | null>(null);
  const [rejected, reject] = useState(false);
  const available = detail.editable ? detail.latest : detail.published;
  const alternate =
    available && available > detail.revision
      ? available
      : detail.editable && previous !== detail.revision
        ? previous
        : null;
  const stale =
    command.failure instanceof TemplateError &&
    command.failure.code !== 'template_read_only' &&
    [404, 409].includes(command.failure.status);
  const enabled =
    visit.writable &&
    !detail.retired &&
    visit.capabilities.kinds.includes(detail.kind) &&
    (detail.editable || detail.published === detail.revision);
  function apply() {
    if (!enabled || !preview || command.busy || !visit.current()) return;
    const insert = tools.prepareInsertion();
    if (!insert) {
      reject(true);
      return;
    }
    reject(false);
    void command.send({ action: 'use', id: detail.id, revision: detail.revision, inputs }, (result) => {
      if (!result.body || result.id !== detail.id || result.revision !== detail.revision) {
        reject(true);
        return;
      }
      try {
        const body = cite
          ? citeTemplate(
              result.body,
              detail,
              location.origin,
              getLocale(),
              m.tpl_post_source({ name: detail.title, revision: detail.revision }),
            )
          : result.body;
        if (insert(body)) {
          close();
        } else reject(true);
      } catch {
        reject(true);
      }
    });
  }
  return (
    <div className="grid min-w-0 gap-4">
      <div className="min-w-0 space-y-1">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ui-control-sm px-0"
          disabled={command.busy}
          onClick={search}
        >
          <ArrowLeft aria-hidden />
          {m.tpl_gallery_search()}
        </Button>
        <h2 tabIndex={-1} ref={heading} lang={detail.language} className="text-xl font-semibold wrap-anywhere">
          {detail.title}
        </h2>
        <TemplateInfo card={detail} compact />
        {transferred && <p className="text-sm">{m.tpl_post_global()}</p>}
        {alternate ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ui-control-sm"
            disabled={command.busy}
            onClick={() => choose(alternate)}
          >
            {m.tpl_post_preview_revision({ revision: alternate })}
          </Button>
        ) : null}
      </div>
      {reference && <Reference reference={reference} />}
      {detail.retired ? (
        <p role="status">{m.tpl_gallery_retired()}</p>
      ) : (
        <>
          <TemplateFill
            guided
            reviewOnly={confirming}
            definition={detail.definition}
            initial={initial}
            disabled={command.busy}
            onInputs={onInputs}
            onChange={show}
          />
          {confirming && preview && detail.definition.fields.length > 0 && (
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled={command.busy}
              className="ui-control-sm justify-self-start px-0"
              onClick={() => confirm(false)}
            >
              {m.tpl_post_edit_answers()}
            </Button>
          )}
          {enabled ? (
            <div className="grid gap-2 border-t bg-popover py-3">
              <label className="inline-flex min-h-9 w-fit items-center gap-2 text-sm">
                <Checkbox disabled={command.busy} checked={cite} onCheckedChange={setCite} />
                {m.tpl_post_cite()}
              </label>
              {!visible ? <p className="text-sm text-muted-foreground">{m.tpl_post_private()}</p> : null}
              {!stale && (
                <div className="flex flex-wrap-reverse items-center gap-2">
                  <Button type="button" className={actionClass} disabled={!preview || command.busy} onClick={apply}>
                    <Plus aria-hidden />
                    {command.busy ? m.candidate_loading() : m.tpl_post_insert()}
                  </Button>
                  {!transferred && (
                    <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">{m.tpl_post_independent()}</p>
                  )}
                </div>
              )}
              {stale ? (
                <>
                  <p role="alert">{m.tpl_post_not_inserted()}</p>
                  <CheckVersion source={detail} choose={choose} keep={keep} retry={apply} canRetry={!!preview} />
                </>
              ) : (
                command.notice
              )}
              {rejected ? (
                <p role="alert" className="text-sm text-destructive">
                  {m.tpl_post_stale()}
                </p>
              ) : null}
            </div>
          ) : (
            <p role="status">{m.tpl_gallery_denied()}</p>
          )}
        </>
      )}
    </div>
  );
}

/** A refused use must not throw away the writer's answers just to check what changed. */
function CheckVersion({
  source,
  choose,
  keep,
  retry,
  canRetry = true,
}: RevisionChoice & {
  source: TemplateSource;
  retry: () => void;
  canRetry?: boolean;
}) {
  const visit = useTemplateVisit();
  const panel = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'compare', source.id],
    queryFn: ({ signal }) => readTemplate({ id: source.id }, signal),
    enabled: visit.current(),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const next = query.data;
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    if (document.activeElement === document.body) node.focus({ preventScroll: true });
    if (node.contains(document.activeElement)) node.scrollIntoView({ block: 'nearest' });
  }, [next, query.error]);
  return (
    <div ref={panel} tabIndex={-1} className="grid min-w-0 gap-2 scroll-my-6 text-sm wrap-anywhere outline-offset-4">
      {query.isError ? (
        <ReadFailure error={query.error} retry={() => void query.refetch()} />
      ) : !next || query.isFetching ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : next.id !== source.id ||
        next.retired ||
        !visit.capabilities.kinds.includes(next.kind) ||
        (!next.editable && next.published !== next.revision) ? (
        <p role="alert">{m.tpl_gallery_missing()}</p>
      ) : next.revision === source.revision ? (
        <Button type="button" className={actionClass} disabled={!canRetry} onClick={retry}>
          {m.subject_view_retry()}
        </Button>
      ) : (
        <>
          <div>
            <p className="font-semibold" lang={next.language}>
              {next.title}
            </p>
            <TemplateInfo card={next} compact />
          </div>
          {next.definition.fields.length ? (
            <ul className="max-h-32 list-disc overflow-auto ps-5" lang={next.language}>
              {next.definition.fields.map((field) => (
                <li key={field.key}>{field.label}</li>
              ))}
            </ul>
          ) : null}
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            {keep && (
              <Button type="button" className={actionClass} onClick={() => keep(next.revision)}>
                {m.tpl_post_keep({ revision: next.revision })}
              </Button>
            )}
            <Button
              type="button"
              variant={keep ? 'outline' : 'default'}
              className={actionClass}
              onClick={() => choose(next.revision)}
            >
              {m.tpl_post_fresh({ revision: next.revision })}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Selected({
  source,
  initial,
  ...insert
}: Insertion & { source: TemplateSource; search: () => void; dismissRef: Props['dismissRef'] }) {
  const visit = useTemplateVisit();
  const [revision, select] = useState(source.revision);
  const [reference, setReference] = useState<AnswerReference>();
  const [answers, fill] = useState(initial);
  const saving = useRef(false);
  const deferredAction = useRef<(() => void) | null>(null);
  const departure = useAuthoringDeparture(
    () => saving.current || !!reference || Object.keys(answers ?? {}).length > 0,
    () => saving.current,
    source.id + '-' + revision,
    () => deferredAction.current?.(),
    undefined,
    undefined,
    answerMessages(),
  );
  function leave(action: () => void) {
    if (saving.current) return;
    deferredAction.current = action;
    departure.requestDiscard(action);
  }
  useImperativeHandle(insert.dismissRef, () => () => leave(insert.close));

  function choose(next: number) {
    leave(() => {
      setReference(undefined);
      fill(undefined);
      select(next);
    });
  }
  // Keep one set for reference. A failed replacement read can be retried without losing it.
  const hasAnswers = Object.values(answers ?? {}).some((value) =>
    Array.isArray(value) ? value.length > 0 : typeof value === 'string' && !!value.trim(),
  );
  function keepAnswers(next: number) {
    if (saving.current || !visit.current()) return;
    setReference(reference ?? { revision, text: answerText(answers) });
    fill(undefined);
    select(next);
  }
  const canKeep = reference ? !hasAnswers : hasAnswers;
  const keep = canKeep ? keepAnswers : undefined;
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'insert', source.id, revision],
    queryFn: ({ signal }) => readTemplate({ id: source.id, revision }, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isError)
    return (
      <>
        <Button
          type="button"
          variant="link"
          className="ui-control-sm justify-self-start"
          onClick={() => leave(insert.search)}
        >
          <ArrowLeft aria-hidden />
          {m.tpl_gallery_search()}
        </Button>
        <ReadFailure error={query.error} retry={() => void query.refetch()} />
        {reference && <Reference reference={reference} />}
        {hasAnswers && <Reference reference={{ revision, text: answerText(answers) }} />}
        {query.error instanceof TemplateError &&
          [404, 409].includes(query.error.status) &&
          query.error.code !== 'template_read_only' && (
            <CheckVersion
              source={{ id: source.id, revision }}
              choose={choose}
              keep={keep}
              retry={() => void query.refetch()}
            />
          )}
      </>
    );
  const detail = query.data;
  if (!detail) return <p role="status">{m.candidate_loading()}</p>;
  if (detail.id !== source.id || detail.revision !== revision) return <p role="alert">{m.tpl_gallery_invalid()}</p>;
  return (
    <FillVersion
      key={detail.revision}
      close={() => {
        departure.release();
        insert.close();
      }}
      search={() => leave(insert.search)}
      tools={insert.tools}
      saving={saving}
      detail={detail}
      previous={source.revision}
      initial={answers}
      onInputs={fill}
      transferred={!!initial}
      choose={choose}
      keep={keep}
      reference={reference}
    />
  );
}

type Props = {
  source?: TemplateSource | undefined;
  initial?: Inputs | undefined;
  board?: SubjectBoard;
  tools?: EditorExtensionTools;
  dismissRef: RefObject<(() => void) | null>;
  close: () => void;
};

function Draft({ tools, board, close, dismissRef }: Props) {
  const visit = useTemplateVisit();
  const [created, saved] = useState<string | null>(null);
  const [definition] = useState(() => {
    try {
      if (board) return boardTemplate(board, boardInput(board).fallback);
      const body = tools?.snapshot();
      return body ? prepareTemplate(body) : null;
    } catch {
      return null;
    }
  });
  if (!visit.writable) return <p role="status">{m.tpl_gallery_denied()}</p>;
  if (!definition) return <p role="alert">{m.tpl_post_save_failed()}</p>;
  if (created)
    return (
      <div className="grid justify-items-start gap-4">
        <p role="status">{m.tpl_post_saved()}</p>
        <a
          className="underline underline-offset-4"
          href={detailHref(getLocale(), created)}
          rel="noopener"
          target="_blank"
        >
          {m.tpl_post_view()}
        </a>
        <Button type="button" className={actionClass} onClick={close}>
          {m.library_selection_review_close()}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm text-muted-foreground">{m.tpl_post_save_notice()}</p>
      <Editor initial={definition} onSaved={saved} cancel={close} dismissRef={dismissRef} />
    </div>
  );
}

function Contents(props: Props) {
  const { tools, board, close } = props;
  const visit = useTemplateVisit();
  const [selection, select] = useState<TemplateSource | 'draft' | null>(props.source ?? (board ? 'draft' : null));
  const picker = useRef<HTMLDivElement>(null);
  useReplacementFocus(picker, selection === null);
  if (board || !tools || selection === 'draft') return <Draft {...props} />;
  if (selection)
    return (
      <div className="grid min-w-0 gap-4">
        <Selected
          dismissRef={props.dismissRef}
          search={() => select(null)}
          source={selection}
          tools={tools}
          close={close}
          initial={selection === props.source ? props.initial : undefined}
        />
      </div>
    );
  return (
    <div ref={picker} tabIndex={-1} aria-label={m.tpl_gallery_search()} role="group" className="grid min-w-0 gap-4">
      {visit.writable && !tools.request ? (
        <Button
          type="button"
          className={actionClass + ' justify-self-start'}
          variant="outline"
          onClick={() => select('draft')}
        >
          <Save aria-hidden />
          {m.tpl_post_save()}
        </Button>
      ) : null}
      <TemplatePicker onChoose={(id, revision) => select({ id, revision })} />
    </div>
  );
}

export function TemplateContents(props: Props) {
  return (
    <TemplateBoundary scope="insert">
      <AuthoringDepartureBoundary>
        <Contents {...props} />
      </AuthoringDepartureBoundary>
    </TemplateBoundary>
  );
}
