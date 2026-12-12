import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { DocumentSnapshot, SubjectBoard } from '@rezics/document';
import { boardTemplate, citeTemplate } from '../threads/template-application';
import type { TemplateDetail, TemplateSource } from '@rezics/document/template-library';
import { prepareTemplate } from '@rezics/document/templates';
import type { EditorExtensionTools } from '@rezics/editor';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, FilePlus2, Plus, Save } from 'lucide-react';
import { lazy, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { boardInput } from '../threads/subject-boards/model';
import { detailHref } from './address';
import { readTemplate } from './api';
import { TemplateInfo } from './common';
import { TemplatePicker } from './gallery';
import { TemplateFill } from './insert-fill';
import { transferAnswers } from './insert-launch';
import { actionClass, ReadFailure, TemplateBoundary, templateReads, useTemplateVisit, useTemplateWrite } from './visit';

export { TemplateFill } from './insert-fill';
const Editor = lazy(() => import('./editor').then(({ TemplateEditor }) => ({ default: TemplateEditor })));

type Inputs = Record<string, unknown>;
type UseProps = TemplateSource & { inputs?: Inputs | undefined };

/** The destination requires its own admission. This action never publishes, saves or appends a Post. */
export function TemplateUse({ id, revision, inputs }: UseProps) {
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
    if (!visit.current() || pending) return;
    setPending(true);
    fail(false);
    const retire = transferAnswers(client, { source: { id, revision }, ...(inputs ? { inputs } : {}) });
    try {
      await router.navigate({
        to: '/discussions/new/$placeId',
        params: { placeId: PAGE_GLOBAL_CONTEXT },
        hash: 'template=' + id + '.' + revision,
      });
    } catch {
      retire?.();
      if (visit.current()) fail(true);
    } finally {
      if (visit.current()) setPending(false);
    }
  }
  return (
    <div>
      <Button type="button" className={actionClass} disabled={pending} onClick={() => void start()}>
        <FilePlus2 aria-hidden />
        {m.tpl_post_new()}
      </Button>
      {error ? <p role="alert">{m.board_start_unavailable()}</p> : null}
    </div>
  );
}

type Insertion = { tools: EditorExtensionTools; close: () => void; initial?: Inputs | undefined };

function FillVersion({
  detail,
  tools,
  close,
  initial,
  choose,
  previous,
}: Insertion & {
  detail: TemplateDetail;
  choose: (revision: number) => void;
  previous: number;
}) {
  const visit = useTemplateVisit();
  const command = useTemplateWrite();
  const visible = detail.visibility === 'public' && detail.published === detail.revision;
  const [cite, setCite] = useState(visible);
  const [inputs, changeInputs] = useState<Inputs>(initial ?? {});
  const [preview, show] = useState<DocumentSnapshot | null>(null);
  const [rejected, reject] = useState(false);
  const available = detail.editable ? detail.latest : detail.published;
  const alternate =
    available && available > detail.revision ? available : previous !== detail.revision ? previous : null;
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
        if (insert(body)) close();
        else reject(true);
      } catch {
        reject(true);
      }
    });
  }
  return (
    <div className="grid min-w-0 gap-4">
      <div className="min-w-0 space-y-1">
        <h3 lang={detail.language} className="text-xl font-semibold wrap-anywhere">
          {detail.title}
        </h3>
        <TemplateInfo card={detail} />
        {alternate ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={actionClass}
            disabled={command.busy}
            onClick={() => choose(alternate)}
          >
            {m.tpl_post_preview_revision({ revision: alternate })}
          </Button>
        ) : null}
      </div>
      {detail.retired ? (
        <p role="status">{m.tpl_gallery_retired()}</p>
      ) : (
        <>
          <TemplateFill
            definition={detail.definition}
            initial={initial}
            disabled={command.busy}
            onInputs={changeInputs}
            onChange={show}
          />
          {enabled ? (
            <div className="sticky bottom-0 grid gap-2 border-t bg-popover py-3">
              <label className="inline-flex min-h-9 w-fit items-center gap-2 text-sm">
                <Checkbox disabled={command.busy} checked={cite} onCheckedChange={setCite} />
                {m.tpl_post_cite()}
              </label>
              {!visible ? <p className="text-sm text-muted-foreground">{m.tpl_post_private()}</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" className={actionClass} disabled={!preview || command.busy} onClick={apply}>
                  <Plus aria-hidden />
                  {command.busy ? m.candidate_loading() : m.tpl_post_insert()}
                </Button>
                <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">{m.tpl_post_independent()}</p>
              </div>
              {command.notice}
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

function Selected({ source, initial, ...insert }: Insertion & { source: TemplateSource }) {
  const visit = useTemplateVisit();
  const [revision, select] = useState<number | undefined>(source.revision);
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'insert', source.id, revision],
    queryFn: ({ signal }) => readTemplate({ id: source.id, ...(revision ? { revision } : {}) }, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isError)
    return (
      <>
        <ReadFailure error={query.error} retry={() => void query.refetch()} />
        {revision ? (
          <Button type="button" variant="outline" className={actionClass} onClick={() => select(undefined)}>
            {m.tpl_post_latest()}
          </Button>
        ) : null}
      </>
    );
  const detail = query.data;
  if (!detail) return <p role="status">{m.candidate_loading()}</p>;
  if (detail.id !== source.id || (revision && detail.revision !== revision))
    return <p role="alert">{m.tpl_gallery_invalid()}</p>;
  return (
    <FillVersion
      key={detail.revision}
      {...insert}
      detail={detail}
      previous={source.revision}
      initial={source.revision === detail.revision ? initial : undefined}
      choose={select}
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
  if (board || !tools || selection === 'draft') return <Draft {...props} />;
  if (selection)
    return (
      <div className="grid min-w-0 gap-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={actionClass + ' justify-self-start'}
          onClick={() => select(null)}
        >
          <ArrowLeft aria-hidden />
          {m.tpl_gallery_title()}
        </Button>
        <Selected
          source={selection}
          tools={tools}
          close={close}
          initial={selection === props.source ? props.initial : undefined}
        />
      </div>
    );
  return (
    <div className="grid min-w-0 gap-4">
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
      <Contents {...props} />
    </TemplateBoundary>
  );
}
