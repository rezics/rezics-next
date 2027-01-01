import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { ActionDisclosure } from '@rezics/ui/action-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import type { ShopSubmission } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { ShopAdmission, ShopFile, ShopRequest, ShopResult } from './asset-shop';
import type { ShopCreatorPicker } from './asset-shop-fields';
import { ProposalForm, SaleTerms, prepareProposal, type Draft } from './asset-shop-proposal';
import { receivedBytes, uploadAsset, type Progress, type Publish } from './asset-shop-upload';
import { EconomyNotice, EconomyTime } from './frame';

type Entry = { row: ShopSubmission; pin: ShopFile; file: File };
type Task = (publish: Publish, signal: AbortSignal, progress: Progress) => Promise<void>;

function ResumeFile({
  row,
  pin,
  resume,
  locale,
}: {
  row: ShopSubmission;
  pin: ShopFile;
  resume: (entry: Entry) => void;
  locale: string;
}) {
  const id = useId();
  const count = receivedBytes(row, pin);
  if (count === pin.size) return null;
  return (
    <div className="space-y-2">
      <FieldLabel htmlFor={id}>
        {m.economy_shop_resume({ file: pin.name })} ·{' '}
        {new Intl.NumberFormat(locale, { style: 'percent', roundingMode: 'floor' }).format(count / pin.size)}
      </FieldLabel>
      <Input
        type="file"
        id={id}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) resume({ row, pin, file });
        }}
      />
    </div>
  );
}

function Submission({
  row,
  scale,
  subject,
  locale,
  publish,
  revise,
  run,
}: {
  row: ShopSubmission;
  scale: number | undefined;
  subject: string;
  locale: string;
  publish: boolean;
  revise: ((row: ShopSubmission) => void) | undefined;
  run: (task: Task) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const owner = row.proposal.creators[0]?.accountId === subject;
  const { submissionId, stamp } = row;
  return (
    <li className="space-y-3 py-4">
      <SaleTerms value={row} locale={locale} accepted={row.accepted} subject={subject} scale={scale} />
      <p className="text-sm">
        {row.review
          ? row.review.changes
            ? m.economy_shop_changes()
            : m.economy_shop_exported()
          : row.ready
            ? m.economy_shop_staged()
            : m.economy_shop_pending()}{' '}
        · <ResourceIdentifier value={submissionId} locale={locale} />
      </p>
      {row.replaces && (
        <p className="text-sm">
          {m.economy_shop_revises()} <ResourceIdentifier value={row.replaces} locale={locale} />
        </p>
      )}
      {row.review && (
        <div className="space-y-2 text-sm">
          <EconomyTime time={row.review.at} locale={locale} />
          {row.review.changes && (
            <>
              <p className="wrap-anywhere">
                <bdi>{row.review.changes}</bdi>
              </p>
              {owner && revise && (
                <Button size="sm" className="ui-control-sm" onClick={() => revise(row)}>
                  {m.economy_shop_revise()}
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {publish &&
        !row.review &&
        owner &&
        row.proposal.files.map((pin) => (
          <ResumeFile
            key={pin.sha256}
            row={row}
            pin={pin}
            locale={locale}
            resume={(entry) =>
              run(async (send, signal, progress) => {
                await uploadAsset(entry.row, entry.pin, entry.file, send, signal, progress);
              })
            }
          />
        ))}
      {publish && owner && (
        <div className="space-y-2">
          {confirm ? (
            <>
              <p className="text-sm">{m.economy_shop_withdraw_warning()}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="ui-control-sm"
                  size="sm"
                  onClick={() =>
                    run(async (send) => {
                      await send({ kind: 'withdraw', submissionId, stamp });
                    })
                  }
                >
                  {m.realm_publication_withdraw()}
                </Button>
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setConfirm(false)}>
                  {m.action_cancel()}
                </Button>
              </div>
            </>
          ) : (
            <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setConfirm(true)}>
              {m.realm_publication_withdraw()}
            </Button>
          )}
        </div>
      )}
      {publish && !owner && !row.accepted.includes(subject) && (
        <Button
          className="ui-control-sm"
          size="sm"
          onClick={() =>
            run(async (send) => {
              await send({ kind: 'consent', submissionId, stamp });
            })
          }
        >
          {m.economy_shop_consent()}
        </Button>
      )}
    </li>
  );
}

export function ShopSubmissions({
  AccountPicker,
  request,
  subject,
  locale,
  admission,
}: ShopCreatorPicker & {
  request: (input: ShopRequest, signal: AbortSignal) => Promise<ShopResult>;
  subject: string;
  locale: string;
  admission: ShopAdmission;
}) {
  const visit = useId();
  const [pages, setPages] = useState(() => firstCursorPage());
  const before = pages.at(-1)?.cursor;
  const [draft, setDraft] = useState<Draft>();
  const [composing, setComposing] = useState(false);
  const [revision, setRevision] = useState<ShopSubmission>();
  const revisionHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (revision) revisionHeading.current?.focus();
  }, [revision]);
  const sales = useQuery({
    queryKey: ['economy-asset-proposal-terms', visit, subject],
    enabled: (composing || !!revision) && admission.sales && admission.publish,
    queryFn: ({ signal }) => request({ kind: 'page', seller: true }, signal),
    retry: false,
    gcTime: 0,
  });
  const currency = !sales.isError && sales.data?.kind === 'page' ? sales.data.page : null;
  const [formRevision, setFormRevision] = useState(0);
  const [featured, setFeatured] = useState<ShopSubmission>();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState('');
  const task = useRef<AbortController | null>(null);
  const statusMessage = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => () => {
      task.current?.abort();
      task.current = null;
    },
    [],
  );
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ['economy-asset-submissions', visit, subject, before],
    queryFn: ({ signal }) =>
      request(
        { kind: 'submissions', ...(before ? { before } : {}) },
        AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      ),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useEffect(() => {
    const refresh = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setFeatured(undefined);
        void refetch();
      }
    };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, [refetch]);
  const page = !isError && data?.kind === 'submissions' ? data.page : null;
  function navigate(next: typeof pages) {
    if (task.current) return;
    setPages(next);
    setFeatured(undefined);
    setStatus('');
  }
  async function run(work: Task) {
    if (task.current || checking || !admission.publish) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    setStatus(m.economy_sending());
    setBusy(true);
    let sent = false;
    let latest: ShopSubmission | undefined;
    const publish: Publish = async (command) => {
      signal.throwIfAborted();
      sent = true;
      const result = await request({ kind: 'publish', command }, signal);
      signal.throwIfAborted();
      if (
        result.kind !== 'submission' ||
        result.submission.submissionId !== command.submissionId ||
        ('stamp' in command && result.submission.stamp !== command.stamp) ||
        result.submission.withdrawn !== (command.kind === 'withdraw')
      )
        throw new Error('Proposal unavailable');
      latest = result.submission;
      return latest;
    };
    const percent = new Intl.NumberFormat(locale, { style: 'percent', roundingMode: 'floor' });
    try {
      await work(publish, signal, (name, fraction, uploading) => {
        if (!signal.aborted)
          setStatus([uploading ? m.library_import_upload() : 'SHA-256', name, percent.format(fraction)].join(' · '));
      });
      if (task.current === controller) setStatus(sent ? m.economy_command_accepted() : '');
    } catch {
      if (task.current === controller)
        setStatus(
          sent ? m.economy_shop_resume_help() : signal.aborted ? m.economy_cancelled() : m.economy_shop_draft_invalid(),
        );
    } finally {
      if (task.current === controller) {
        task.current = null;
        if (latest) setFeatured(latest.withdrawn ? undefined : latest);
        if (sent) {
          setChecking(true);
          void refetch().finally(() => setChecking(false));
        }
        setBusy(false);
        statusMessage.current?.focus();
      }
    }
  }
  const start = (form: FormData) =>
    void run(async (_, signal, progress) => {
      if (!currency) return;
      const fields = await prepareProposal(form, subject, locale, currency.scale, signal, progress);
      const result = await request({ kind: 'page', seller: true }, signal);
      signal.throwIfAborted();
      if (result.kind !== 'page' || result.page.assetId !== currency.assetId || result.page.scale !== currency.scale)
        throw new Error('Selling unavailable');
      setDraft({ ...fields, assetId: result.page.assetId, scale: result.page.scale, feeBps: result.page.feeBps });
    });
  function submit(review: Draft) {
    void run(async (send, signal, progress) => {
      const { submissionId, proposal, assetId, feeBps } = review;
      let row = await send({
        kind: 'submit',
        ...(revision ? { replaces: revision.submissionId } : {}),
        submissionId,
        proposal,
        expectedAssetId: assetId,
        expectedFeeBps: feeBps,
      });
      setDraft(undefined);
      setComposing(false);
      setRevision(undefined);
      setFormRevision((current) => current + 1);
      for (const [index, pin] of proposal.files.entries()) {
        row = await uploadAsset(row, pin, review.selected[index]!, send, signal, progress);
      }
    });
  }
  if (isPending) return <p role="status">{m.economy_loading()}</p>;
  if (!page)
    return (
      <>
        {status && !busy && <p role="status">{status}</p>}
        <EconomyNotice kind="unavailable" retry={() => void refetch()} />
      </>
    );
  const proposal = (
    <div className="space-y-3">
      <div hidden={!!draft}>
        {currency ? (
          <ProposalForm
            key={JSON.stringify([subject, currency.assetId])}
            initial={revision?.proposal}
            AccountPicker={AccountPicker}
            subject={subject}
            review={start}
            currency={currency}
            locale={locale}
          />
        ) : sales.isPending ? (
          m.economy_loading()
        ) : (
          <EconomyNotice kind="unavailable" retry={() => void sales.refetch()} />
        )}
      </div>
      {draft && (
        <div className="space-y-3">
          <SaleTerms value={draft} locale={locale} subject={subject} scale={draft.scale} />
          <p className="text-sm text-muted-foreground">{m.economy_shop_test({ asset: draft.assetId })}</p>
          <p className="text-sm">{m.economy_shop_submit_terms()}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="ui-control-sm" onClick={() => submit(draft)}>
              {m.economy_shop_send_files()}
            </Button>
            <Button size="sm" variant="outline" className="ui-control-sm" onClick={() => setDraft(undefined)}>
              {m.economy_back()}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
  const pinned =
    featured && !page.submissions.some((row) => row.submissionId === featured.submissionId) ? [featured] : [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div ref={statusMessage} tabIndex={-1} role="status" className="text-sm">
          {status}
        </div>
        {checking ? (
          <p role="status">{m.economy_loading()}</p>
        ) : busy ? (
          <Button size="sm" variant="outline" className="ui-control-sm" onClick={() => task.current?.abort()}>
            {m.action_cancel()}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="ui-control-sm"
            onClick={() => {
              setFeatured(undefined);
              void refetch();
            }}
          >
            {m.economy_refresh()}
          </Button>
        )}
      </div>
      <div className="space-y-4" inert={busy || checking}>
        {admission.sales &&
          admission.publish &&
          (revision ? (
            <div className="space-y-3">
              <h3 tabIndex={-1} ref={revisionHeading} className="font-semibold">
                {m.economy_shop_revise()} · {revision.proposal.title}
              </h3>
              <p className="text-sm wrap-anywhere">
                <bdi>{revision.review?.changes}</bdi>
              </p>
              {proposal}
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                onClick={() => {
                  setRevision(undefined);
                  setDraft(undefined);
                }}
              >
                {m.action_cancel()}
              </Button>
            </div>
          ) : (
            <ActionDisclosure label={m.creator_new_offer()} key={formRevision} onOpenChange={setComposing}>
              {proposal}
            </ActionDisclosure>
          ))}
        {!pinned.length && !page.submissions.length && <p>{m.economy_shop_no_submissions()}</p>}
        <ul className="divide-y">
          {[...pinned, ...page.submissions].map((row) => (
            <Submission
              key={row.submissionId}
              scale={page.currency?.assetId === row.assetId ? page.currency.scale : undefined}
              row={row}
              subject={subject}
              locale={locale}
              publish={admission.publish}
              revise={
                !composing &&
                !revision &&
                !draft &&
                admission.sales &&
                admission.publish &&
                ![...pinned, ...page.submissions].some((current) => current.replaces === row.submissionId)
                  ? setRevision
                  : undefined
              }
              run={run}
            />
          ))}
        </ul>
        <VisitedPageNavigation
          {...cursorPageNavigation(pages, page.next, navigate)}
          locale={locale}
          section={m.economy_shop_submissions()}
          busy={busy || checking}
        />
      </div>
    </div>
  );
}
