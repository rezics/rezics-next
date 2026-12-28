import type { BuyerPaymentMethodList, BuyerPaymentMethodSetup } from '@rezics/client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { ArrowLeft, CreditCard, Plus } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { PendingPage } from '../../shell/pending';
import { ErrorPage, NotFoundPage } from '../../shell/route-state';
import { useBuyerCurrentOrigin, type BuyerCurrentOrigin } from '../buyer-current-origin';
import {
  changePaymentMethods,
  readPaymentMethods,
  type PaymentMethodCommand,
  type PaymentMethodsResult,
} from './actions';
import { StripeCardSetup, type CardHandoff } from './stripe-card';

type ListRead = Extract<PaymentMethodsResult<BuyerPaymentMethodList>, { kind: 'ready' }>;
type Method = BuyerPaymentMethodList['methods'][number];
type Feedback = 'setupFailed' | 'startFailed' | 'providerError' | 'pending' | 'saved' | 'removeFailed' | 'removed';

export function PaymentMethodsCurrent({ initial }: { initial: ListRead }) {
  const locale = getLocale();
  const subject = initial.subject;
  const viewer = useBuyerCurrentOrigin('payment_method.list', locale);
  const writer = useBuyerCurrentOrigin('payment_method.begin', locale);
  if (viewer.hydrated && !viewer.origin.isCurrent()) {
    if (viewer.state === 'signed-out' || viewer.admission === 'denied') return <NotFoundPage />;
    if (viewer.state === 'unavailable' || viewer.admission === 'unavailable') return <ErrorPage />;
    return <PendingPage />;
  }
  const current = viewer.hydrated ? viewer.subject : subject;
  if (!current) return <PendingPage />;
  return (
    <PaymentMethodsWorkspace
      key={viewer.generation}
      subject={current}
      origin={viewer.origin}
      writer={writer.origin}
      initial={viewer.seed && subject === current ? initial.value : null}
    />
  );
}

function feedbackText(feedback: Feedback) {
  switch (feedback) {
    case 'setupFailed':
      return m.payment_methods_setup_failed();
    case 'startFailed':
      return m.payment_methods_start_failed();
    case 'providerError':
      return m.payment_methods_confirmation_failed();
    case 'pending':
      return m.payment_methods_pending();
    case 'saved':
      return m.payment_methods_saved();
    case 'removeFailed':
      return m.payment_methods_remove_failed();
    case 'removed':
      return m.payment_methods_removed();
  }
}

function PaymentMethodsWorkspace({
  origin,
  writer,
  subject,
  initial,
}: {
  origin: BuyerCurrentOrigin;
  writer: BuyerCurrentOrigin;
  subject: string;
  initial: BuyerPaymentMethodList | null;
}) {
  const consentId = useId();
  const savedId = useId();
  const setupId = useId();
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const [adding, setAdding] = useState(false);
  const startKey = useRef<string>(undefined);
  const locking = useRef(false);
  const [list, setList] = useState(initial);
  const [read, setRead] = useState<'ready' | 'loading' | 'denied' | 'unavailable'>(initial ? 'ready' : 'loading');
  const [handoff, setHandoff] = useState<CardHandoff>();
  const [consent, setConsent] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [busy, setBusy] = useState(false);

  useLoadingFeedback(busy);

  const close = useCallback(() => {
    setHandoff(undefined);
    setList(null);
    setRead('denied');
  }, []);

  const refresh = useCallback(async () => {
    try {
      const result = await readPaymentMethods();
      if (!origin.isCurrent()) return;
      if (result.kind === 'denied' || (result.kind === 'ready' && result.subject !== subject)) {
        close();
        return;
      }
      if (result.kind === 'ready') {
        setHandoff((current) => (current?.id === result.value.setup?.id ? current : undefined));
        setList(result.value);
        setRead('ready');
        return;
      }
    } catch {
      if (!origin.isCurrent()) return;
    }
    setList(null);
    setHandoff(undefined);
    setRead('unavailable');
  }, [close, origin, subject]);

  useEffect(() => {
    if (initial === null && origin.isCurrent()) void refresh();
  }, [initial, origin, refresh]);
  useEffect(
    () =>
      writer.onRetire(() => {
        setHandoff(undefined);
        setConsent(false);
        setAdding(false);
        startKey.current = undefined;
      }),
    [writer],
  );
  useEffect(() => {
    if (!busy && (feedback === 'saved' || feedback === 'removed')) savedHeading.current?.focus();
  }, [busy, feedback]);

  function acceptSetup(result: BuyerPaymentMethodSetup, check: boolean, providerFailed = false) {
    const { id, state, clientSecret, publishableKey } = result;
    if (state === 'succeeded' || state === 'canceled') {
      setHandoff(undefined);
      setConsent(false);
      startKey.current = undefined;
      setAdding(false);
      setFeedback(state === 'succeeded' ? 'saved' : 'setupFailed');
      return refresh();
    }
    setList((current) => (current ? { ...current, setup: { id, state } } : null));
    if (state === 'pending' && clientSecret && publishableKey) {
      setHandoff({ id, clientSecret, publishableKey });
    } else if (!providerFailed || state === 'recovery_required') {
      setHandoff(undefined);
    }
    if (providerFailed) setFeedback('providerError');
    else if (check && state === 'pending') setFeedback('pending');
  }

  async function command(intent: PaymentMethodCommand, provider?: () => Promise<boolean>) {
    const csrfToken = writer.credential();
    if (!csrfToken || locking.current) return;
    locking.current = true;
    setBusy(true);
    setFeedback(undefined);
    const failure = intent.kind === 'remove' ? 'removeFailed' : intent.kind === 'start' ? 'startFailed' : 'setupFailed';
    try {
      const providerFailed = provider ? !(await provider().catch(() => false)) : false;
      if (writer.credential() !== csrfToken) return;
      const result = await changePaymentMethods({
        data: { ...intent, subject },
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!origin.isCurrent() || !writer.isCurrent()) return;
      if (result.kind === 'denied' || (result.kind === 'ready' && result.subject !== subject)) {
        close();
        return;
      }
      if (result.kind !== 'ready') {
        setFeedback(failure);
        if (intent.kind === 'remove' || result.kind === 'conflict') await refresh();
        return;
      }
      if (result.value.state === 'removed') {
        setFeedback('removed');
        await refresh();
      } else {
        await acceptSetup(result.value, intent.kind === 'confirm', providerFailed);
      }
    } catch {
      if (origin.isCurrent() && writer.isCurrent()) {
        setFeedback(failure);
        if (intent.kind === 'remove') await refresh();
      }
    } finally {
      locking.current = false;
      if (origin.isCurrent()) setBusy(false);
    }
  }

  if (read === 'denied') return <NotFoundPage />;
  const canManage = writer.isCurrent();
  const disabled = busy || !writer.credential();
  const setup = list?.setup;
  const showSetup = !!setup || !!handoff || !list?.methods.length;
  const methods = list?.methods ?? [];

  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-12 wrap-anywhere">
      <header className="space-y-2">
        <a
          href={`/${getLocale()}/settings#account`}
          className="inline-flex ui-control items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {m.payment_methods_back()}
        </a>
        <PageHeading>{m.payment_methods_title()}</PageHeading>
      </header>
      {read === 'loading' ? <p role="status">{m.payment_methods_loading()}</p> : null}
      {read === 'unavailable' ? (
        <Alert variant="destructive">
          <AlertDescription className="space-y-2">
            <p>{m.payment_methods_list_unavailable()}</p>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setRead('loading');
                void refresh();
              }}
            >
              {m.settings_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <p role="status" className="text-sm font-medium empty:hidden">
        {busy ? m.payment_methods_working() : feedback ? feedbackText(feedback) : null}
      </p>
      {list && (
        <>
          {canManage && (
            <Collapsible
              open={showSetup || adding}
              onOpenChange={(open) => {
                if (busy || showSetup) return;
                setAdding(open);
                if (!open) setConsent(false);
              }}
            >
              {!showSetup && (
                <CollapsibleTrigger
                  render={<Button className="ui-control" type="button" disabled={disabled} variant={adding ? 'outline' : 'default'} />}
                >
                  {!adding && <Plus aria-hidden="true" />}
                  {adding ? m.payment_methods_cancel() : m.payment_methods_add_title()}
                </CollapsibleTrigger>
              )}
              <CollapsibleContent>
                <ContentSection aria-labelledby={setupId} className={showSetup ? '' : 'mt-4'}>
                  <ContentSectionHeader>
                    <ContentSectionTitle>
                      <h2 id={setupId}>{m.payment_methods_add_title()}</h2>
                    </ContentSectionTitle>
                    <p className="text-sm text-muted-foreground">{m.payment_methods_test_notice()}</p>
                  </ContentSectionHeader>
                  <ContentSectionBody className="space-y-4">
                    {handoff ? (
                      <StripeCardSetup
                        handoff={handoff}
                        origin={writer}
                        busy={disabled}
                        onSubmit={(send) => void command({ kind: 'confirm', id: handoff.id }, send)}
                        onCheck={() => void command({ kind: 'resume', id: handoff.id })}
                      />
                    ) : setup ? (
                      <>
                        {feedback !== 'pending' && (
                          <p>
                            {setup.state === 'recovery_required'
                              ? m.payment_methods_recovery_required()
                              : m.payment_methods_interrupted()}
                          </p>
                        )}
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          disabled={disabled}
                          onClick={() => void command({ kind: 'resume', id: setup.id })}
                        >
                          {setup.state === 'recovery_required' || feedback === 'pending'
                            ? m.payment_methods_check_setup()
                            : m.payment_methods_resume()}
                        </Button>
                      </>
                    ) : (
                      <>
                        <div className="flex max-w-prose items-start gap-3 text-sm leading-6">
                          <Checkbox
                            id={consentId}
                            checked={consent}
                            disabled={disabled}
                            onCheckedChange={setConsent}
                            className="mt-1 shrink-0"
                          />
                          <label htmlFor={consentId}>{m.payment_methods_consent()}</label>
                        </div>
                        <Button
                          className="ui-control"
                          type="button"
                          disabled={disabled || !consent}
                          onClick={() => {
                            if (!consent) return;
                            startKey.current ??= crypto.randomUUID();
                            void command({ kind: 'start', key: startKey.current, onSessionReuse: true });
                          }}
                        >
                          {m.payment_methods_continue()}
                        </Button>
                      </>
                    )}
                  </ContentSectionBody>
                </ContentSection>
              </CollapsibleContent>
            </Collapsible>
          )}
          <ContentSection aria-labelledby={savedId}>
            <ContentSectionHeader>
              <ContentSectionTitle>
                <h2
                  id={savedId}
                  ref={savedHeading}
                  tabIndex={-1}
                  className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]"
                >
                  {m.payment_methods_saved_title()}
                </h2>
              </ContentSectionTitle>
            </ContentSectionHeader>
            <ContentSectionBody>
              {methods.length ? (
                <ul className="divide-y">
                  {methods.map((method) => (
                    <MethodRow
                      key={method.id}
                      method={method}
                      disabled={disabled}
                      remove={canManage ? () => void command({ kind: 'remove', id: method.id }) : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{m.payment_methods_empty()}</p>
              )}
            </ContentSectionBody>
          </ContentSection>
        </>
      )}
    </article>
  );
}

function MethodRow({
  method,
  disabled,
  remove,
}: {
  method: Method;
  disabled: boolean;
  remove: (() => void) | undefined;
}) {
  const [confirming, setConfirming] = useState(false);
  if (method.state === 'removing')
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3">
        <span>{m.payment_methods_removing()}</span>
        {remove ? (
          <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={remove}>
            {m.payment_methods_retry_removal()}
          </Button>
        ) : null}
      </li>
    );
  const display = m.payment_methods_masked_card({
    brand: cardBrands[method.brand] ?? method.brand,
    last4: method.last4,
  });
  const expiry = m.payment_methods_expiry({
    month: String(method.expiryMonth).padStart(2, '0'),
    year: String(method.expiryYear),
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 flex-1 basis-44 items-center gap-3">
        <CreditCard className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5 tabular-nums">
          <p className="font-medium">{display}</p>
          <p className="text-sm text-muted-foreground">{expiry}</p>
        </div>
      </div>
      {remove ? (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogTrigger
            render={
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={disabled}
                aria-label={m.payment_methods_remove_named({ card: display })}
              />
            }
          >
            {m.payment_methods_remove()}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.payment_methods_remove_title()}</AlertDialogTitle>
              <AlertDialogDescription className="wrap-anywhere">
                {m.payment_methods_remove_confirm({ card: display })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="ui-control">{m.payment_methods_cancel()}</AlertDialogCancel>
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                disabled={disabled}
                onClick={() => {
                  setConfirming(false);
                  remove();
                }}
              >
                {m.payment_methods_remove()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </li>
  );
}

const cardBrands: Record<string, string> = {
  amex: 'American Express',
  cartes_bancaires: 'Cartes Bancaires',
  diners: 'Diners Club',
  discover: 'Discover',
  jcb: 'JCB',
  mastercard: 'Mastercard',
  unionpay: 'UnionPay',
  visa: 'Visa',
};
