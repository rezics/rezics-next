import { downloadInteractiveSource, uploadInteractive } from '@rezics/client/interactive-post';
import { buildInteractiveWeb, InteractiveWebError, type InteractiveWebPackage } from '@rezics/interactive-web';
import type { InteractiveRequest, InteractiveResponse, InteractiveUpload } from '@rezics/operations/interactive-post';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import { Check, Download, RefreshCw } from 'lucide-react';
import { useId, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { callInteractive } from '../client';
import { InteractiveClient } from '../context';
import { InteractivePlayer } from '../player';
import { stateTitle } from '../review/state';
import { canResume, targetKey, type AuthorSelection } from './model';
import { blankCode, buildInput, importWorkspace, restoreWorkspace, type Workspace } from './source';
import { Choice, SourceEditor } from './source-editor';

export type EditorProps = {
  selection: AuthorSelection;
  request: InteractiveRequest['submit'] | undefined;
  fingerprint: string | undefined;
  title: string | undefined;
  covers: { id: string; alt: string }[];
  locked: boolean;
  pending: boolean;
  draftable: boolean;
  signal: AbortSignal;
  current: () => boolean;
  update: (selection: AuthorSelection) => void;
  setBusy: (busy: boolean) => void;
  replaceOpeningKey: ((key: string) => void) | undefined;
};

function sizes({ source, output }: Pick<InteractiveUpload, 'source' | 'output'>) {
  const formatter = new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'byte', unitDisplay: 'long' });
  return m.interactive_author_sizes({
    source: formatter.format(source.byteCount),
    output: formatter.format(output.byteCount),
  });
}

type Job = 'check' | 'upload' | 'read' | 'review' | 'cancel';

function useAuthorRequest({ locked, signal, current, setBusy }: EditorProps) {
  const controller = useRef<AbortController | null>(null);
  const [job, setJob] = useState<Job>();
  const [failure, setFailure] = useState<string>();
  useLayoutEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
      setBusy(false);
    },
    [signal, setBusy],
  );
  useLayoutEffect(() => {
    if (locked) controller.current?.abort();
  }, [locked]);

  async function perform(kind: Job, work: (signal: AbortSignal) => Promise<void>) {
    if (locked || controller.current || !current() || signal.aborted) return;
    const owner = new AbortController();
    controller.current = owner;
    const request = AbortSignal.any([signal, owner.signal]);
    setBusy(true);
    setJob(kind);
    setFailure(undefined);
    try {
      await work(request);
    } catch (error) {
      if (request.aborted || !current()) return;
      const detail =
        error instanceof InteractiveWebError
          ? error.message
          : error instanceof Error && 'code' in error && typeof error.code === 'string'
            ? error.code
            : '';
      setFailure([m.interactive_author_error(), detail].filter(Boolean).join(' '));
    } finally {
      if (controller.current === owner) {
        controller.current = null;
        setBusy(false);
        setJob(undefined);
      }
    }
  }

  return { perform, failure, job, disabled: locked || Boolean(job), pause: () => controller.current?.abort() };
}

/** Source is local until the explicit upload. Only the verified, server-sealed version can run in the player. */
export function InteractiveEditor(props: EditorProps) {
  const call = useContext(InteractiveClient) ?? callInteractive;
  const canPreview = useOperationAdmission('interactive_post.admission', undefined, true) === 'available';
  const { selection, title, request, fingerprint, update, covers, pending, draftable } = props;
  const { target, sealed, coverImageId, review } = selection;
  const { perform, failure, job, disabled, pause } = useAuthorRequest(props);
  const [source, setSource] = useState<Workspace>(() => blankCode());
  const [editing, setEditing] = useState(false);
  const [prepared, setPrepared] = useState<{ build: InteractiveWebPackage; key: string }>();
  const [upload, setUpload] = useState<InteractiveUpload>();
  const [sent, setSent] = useState(0);
  const [history, setHistory] = useState<InteractiveResponse['uploads']>();
  const [confirmed, setConfirmed] = useState<string>();
  const [withdrawVersion, setWithdrawVersion] = useState<number>();
  const attempt = useRef<{ fingerprint: string; key: string } | undefined>(undefined);
  const confirmationId = useId();
  const current = useRef(props);
  current.current = props;
  const version = review?.summary;
  const changed = review && review.fingerprint !== fingerprint;
  const held = version?.state === 'pending' || version?.state === 'approved';
  const coverOptions = [
    { value: 'none', label: m.interactive_author_cover_none() },
    ...covers
      .filter(({ alt }) => alt)
      .map(({ id, alt }, i) => ({
        value: id,
        label: m.interactive_author_cover_image({ number: i + 1 }) + ' · ' + alt,
      })),
  ];
  const missingCover = !!coverImageId && !coverOptions.some(({ value }) => value === coverImageId);

  function write(source: Workspace) {
    setSource(source);
    setPrepared(undefined);
    setConfirmed(undefined);
    setHistory(undefined);
    update({ ...selection, sealed: undefined, review: undefined });
  }

  async function check(next: Workspace, signal: AbortSignal) {
    const build = await buildInteractiveWeb(buildInput(next));
    signal.throwIfAborted();
    if (
      upload &&
      (build.manifest.source.sha256 !== upload.source.sha256 || build.manifest.output.sha256 !== upload.output.sha256)
    )
      throw new InteractiveWebError('invalid_source', 'index.html', m.interactive_author_reselect());
    setPrepared({ build, key: crypto.randomUUID() });
  }

  function importSource(files: File[], folder: boolean) {
    void perform('check', async (signal) => {
      const next = await importWorkspace(files, folder, signal);
      signal.throwIfAborted();
      write(next);
      await check(next, signal);
    });
  }

  function send() {
    if (!prepared) return;
    void perform('upload', async (signal) => {
      const receipt = await uploadInteractive(call, prepared.build, {
        target,
        key: prepared.key,
        resume: upload?.packageVersionId,
        signal,
        onProgress: (bytes, status) => {
          if (!signal.aborted && props.current()) {
            setSent(bytes);
            setUpload(status);
          }
        },
      });
      signal.throwIfAborted();
      selectSealed(receipt);
    });
  }

  function selectSealed(receipt: InteractiveUpload) {
    setUpload(undefined);
    setPrepared(undefined);
    setSource(blankCode());
    setSent(0);
    setEditing(false);
    update({
      ...selection,
      target: receipt.target,
      sealed: { packageVersionId: receipt.packageVersionId, byteCount: receipt.output.byteCount },
      review: undefined,
    });
  }

  function cancelUpload() {
    if (!upload) return;
    void perform('cancel', async (signal) => {
      const { packageVersionId } = upload;
      const cancelled = await call(
        'cancel',
        { packageVersionId },
        { signal, idempotencyKey: packageVersionId + '-cancel' },
      );
      signal.throwIfAborted();
      if (cancelled.state !== 'cancelled') throw new Error('Upload still active');
      setUpload(undefined);
      setSent(0);
      setPrepared(undefined);
    });
  }

  function viewUploads(cursor?: string) {
    void perform('read', async (signal) => {
      const result = await call('uploads', cursor ? { cursor } : {}, { signal });
      signal.throwIfAborted();
      setHistory({
        ...result,
        items: result.items.filter((item) => item.state !== 'cancelled' && canResume(target, item.target)),
      });
    });
  }

  function chooseUpload(item: InteractiveUpload) {
    void perform('read', async (signal) => {
      const active = await call('status', { packageVersionId: item.packageVersionId }, { signal });
      signal.throwIfAborted();
      if (active.state === 'cancelled' || !canResume(target, active.target)) throw new Error('Wrong upload');
      if (active.target.kind === 'opening' && targetKey(target) !== targetKey(active.target)) {
        if (current.current.pending || current.current.covers.length || !props.replaceOpeningKey)
          throw new Error('Opening already owns images');
        props.replaceOpeningKey(active.target.idempotencyKey);
      }
      setHistory(undefined);
      setPrepared(undefined);
      if (active.state === 'sealed') selectSealed(active);
      else {
        setUpload(active);
        update({ ...selection, target: active.target });
      }
    });
  }

  function readSource(download: boolean) {
    if (!sealed) return;
    void perform('read', async (signal) => {
      const { packageVersionId } = sealed;
      const status = await call('status', { packageVersionId }, { signal });
      if (status.packageVersionId !== packageVersionId || status.state !== 'sealed') throw new Error('Unsealed source');
      const bytes = await downloadInteractiveSource(call, { purpose: 'author', packageVersionId }, status.source, {
        signal,
      });
      signal.throwIfAborted();
      if (!props.current()) return;
      if (download) downloadLocalBlob(new Blob([bytes], { type: 'application/zip' }), 'interactive-source.zip');
      else {
        setSource(restoreWorkspace(bytes));
        setEditing(true);
      }
    });
  }

  function submit() {
    if (!request || !fingerprint || confirmed !== fingerprint || pending || missingCover) return;
    void perform('review', async (signal) => {
      if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
      const summary = await call('submit', request, { signal, idempotencyKey: attempt.current.key });
      signal.throwIfAborted();
      if (summary.packageVersionId !== request.packageVersionId) throw new Error('Unexpected submission');
      attempt.current = undefined;
      setConfirmed(undefined);
      update({ ...selection, review: { summary, fingerprint } });
    });
  }

  function withdraw() {
    if (!review || !held || withdrawVersion !== review.summary.version) return;
    void perform('review', async (signal) => {
      const { approvalId, version } = review.summary;
      const summary = await call(
        'withdraw',
        { approvalId, expectedVersion: version },
        {
          signal,
          idempotencyKey: approvalId + '-withdraw-' + version,
        },
      );
      signal.throwIfAborted();
      setWithdrawVersion(undefined);
      setConfirmed(undefined);
      update({ ...selection, review: { ...review, summary } });
    });
  }

  function refresh() {
    if (!review) return;
    void perform('review', async (signal) => {
      const summary = await call('inspect', { role: 'author', approvalId: review.summary.approvalId }, { signal });
      signal.throwIfAborted();
      if (
        summary.approvalId !== review.summary.approvalId ||
        summary.packageVersionId !== selection.sealed?.packageVersionId
      )
        throw new Error('Unexpected submission');
      setWithdrawVersion(undefined);
      update({ ...selection, review: { ...review, summary } });
    });
  }

  return (
    <section className="min-w-0 space-y-3 border-y py-3 text-sm wrap-anywhere" aria-label={m.interactive_author_add()}>
      <h3 className="font-semibold">{m.interactive_author_add()}</h3>
      <p>{m.interactive_author_intro()}</p>
      {!sealed || editing ? (
        <SourceEditor
          source={source}
          disabled={disabled || Boolean(upload && prepared)}
          onChange={write}
          onImport={importSource}
        />
      ) : null}
      {!sealed && (
        <>
          {upload && !prepared && <p role="status">{m.interactive_author_reselect()}</p>}
          {prepared && (
            <p role="status" className="font-medium tabular-nums">
              {sizes(prepared.build.manifest)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {prepared ? (
              <Button type="button" className="ui-control" disabled={disabled} onClick={send}>
                {upload ? m.interactive_author_resume() : m.interactive_author_upload()}
              </Button>
            ) : (
              <Button
                type="button"
                className="ui-control"
                disabled={disabled}
                onClick={() => void perform('check', (signal) => check(source, signal))}
              >
                {m.interactive_author_check()}
              </Button>
            )}
            {job === 'upload' ? (
              <Button type="button" variant="outline" className="ui-control" onClick={pause}>
                {m.interactive_author_pause()}
              </Button>
            ) : upload ? (
              <Button type="button" variant="outline" className="ui-control" disabled={disabled} onClick={cancelUpload}>
                {m.interactive_author_cancel_upload()}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                aria-expanded={!!history}
                onClick={() => (history ? setHistory(undefined) : viewUploads())}
              >
                {m.interactive_author_uploads()}
              </Button>
            )}
          </div>
          {upload && prepared && (
            <progress
              className="w-full"
              value={sent}
              max={prepared.build.source.length}
              aria-label={m.interactive_author_upload()}
            />
          )}
          {history && (
            <div className="min-w-0 space-y-2">
              {!history.items.length && <p>{m.interactive_author_no_uploads()}</p>}
              {history.items.map((item) => (
                <div key={item.packageVersionId} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    {sizes(item)} · <bdi dir="ltr">{item.source.sha256.slice(0, 12)}</bdi>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={
                      disabled ||
                      pending ||
                      (item.target.kind === 'opening' &&
                        targetKey(item.target) !== targetKey(target) &&
                        covers.length > 0)
                    }
                    onClick={() => chooseUpload(item)}
                  >
                    {item.state === 'sealed' ? m.interactive_author_reuse() : m.interactive_author_resume()}
                  </Button>
                </div>
              ))}
              {history.next && (
                <Button
                  type="button"
                  className="ui-control"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => viewUploads(history.next!)}
                >
                  {m.interactive_author_next()}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {sealed && (
        <>
          {canPreview && !props.locked && (
            <InteractivePlayer
              launch={{ purpose: 'author', packageVersionId: sealed.packageVersionId }}
              byteCount={sealed.byteCount}
              title={title}
            />
          )}
          <div className="flex flex-wrap gap-2">
            {!editing && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() => readSource(false)}
              >
                {m.interactive_author_source()}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              disabled={disabled}
              onClick={() => readSource(true)}
            >
              <Download aria-hidden="true" />
              {m.interactive_author_download()}
            </Button>
          </div>
          {coverOptions.length > 1 || coverImageId ? (
            <Choice
              label={m.interactive_author_cover()}
              items={coverOptions}
              value={missingCover ? 'none' : (coverImageId ?? 'none')}
              disabled={disabled || pending}
              onChange={(value) => {
                setConfirmed(undefined);
                update({ ...selection, coverImageId: value === 'none' ? undefined : value });
              }}
            />
          ) : (
            <p className="text-muted-foreground">{m.interactive_author_cover_prompt()}</p>
          )}
          {missingCover && (
            <div role="alert">
              <p>{m.interactive_author_missing_cover()}</p>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() => update({ ...selection, coverImageId: undefined })}
              >
                {m.interactive_author_cover_none()}
              </Button>
            </div>
          )}
          {!held && (
            <p className="text-muted-foreground">
              {draftable && target.kind === 'edit'
                ? m.interactive_author_review_hint()
                : m.interactive_author_review_only()}
            </p>
          )}
          {version && (
            <div role="status" className="flex flex-wrap items-center gap-2">
              {!changed && version.state === 'approved' && <Check className="size-4" aria-hidden="true" />}
              <span className="font-medium">
                {changed ? m.interactive_author_changed() : stateTitle(version.state)}
              </span>
              <Button type="button" variant="outline" className="ui-control" disabled={disabled} onClick={refresh}>
                <RefreshCw aria-hidden="true" /> {m.interactive_author_refresh()}
              </Button>
              {held && (
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  disabled={disabled}
                  onClick={() => setWithdrawVersion(version.version)}
                >
                  {m.studio_interactive_withdraw()}
                </Button>
              )}
              {version.reason && (
                <p className="basis-full" dir="auto">
                  {version.reason}
                </p>
              )}
            </div>
          )}
          {held && (changed || draftable) && <p className="text-muted-foreground">{m.interactive_author_held()}</p>}
          {held && version && withdrawVersion === version.version && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="basis-full">{m.studio_interactive_withdraw_help()}</p>
              <Button type="button" className="ui-control" variant="destructive" disabled={disabled} onClick={withdraw}>
                {m.studio_interactive_withdraw()}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() => setWithdrawVersion(undefined)}
              >
                {m.action_cancel()}
              </Button>
            </div>
          )}
          {request && !missingCover ? (
            !held && !['published', 'suspended'].includes(version?.state ?? '') ? (
              <div className="min-w-0 space-y-2">
                <p>
                  {m.thread_history_licence()} · <bdi>{request.licence}</bdi>
                </p>
                <Field orientation="horizontal" className="min-w-0 gap-2">
                  <Checkbox
                    id={confirmationId}
                    checked={confirmed === fingerprint}
                    disabled={disabled || pending}
                    onCheckedChange={(checked) => setConfirmed(checked ? fingerprint : undefined)}
                  />
                  <FieldLabel className="min-h-10 min-w-0 cursor-pointer whitespace-normal" htmlFor={confirmationId}>
                    {m.interactive_author_confirm()}
                  </FieldLabel>
                </Field>
                <Button
                  type="button"
                  className="ui-control"
                  disabled={disabled || pending || !fingerprint || confirmed !== fingerprint}
                  onClick={submit}
                >
                  {m.interactive_author_submit()}
                </Button>
              </div>
            ) : null
          ) : (
            !missingCover && <p role="status">{m.interactive_author_visible()}</p>
          )}
        </>
      )}
      {job && (
        <p role="status" className="flex items-center gap-2">
          <Spinner aria-hidden="true" role="presentation" />
          {m.interactive_author_loading()}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
    </section>
  );
}
