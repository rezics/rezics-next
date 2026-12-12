import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { BuyerCurrentOrigin } from '../buyer-current-origin';

type CardElement = {
  mount(target: HTMLElement): void;
  destroy(): void;
  on(event: 'ready', callback: () => void): void;
  on(event: 'change', callback: (event: { complete: boolean }) => void): void;
};

type StripeResult = { setupIntent?: { status: string }; error?: unknown };
type Stripe = {
  elements(): { create(type: 'card', options: { hidePostalCode: boolean }): CardElement };
  retrieveSetupIntent(clientSecret: string): Promise<StripeResult>;
  confirmCardSetup(clientSecret: string, data?: { payment_method: { card: CardElement } }): Promise<StripeResult>;
};
type StripeWindow = Window & { Stripe?: (key: string, options: { locale: string }) => Stripe };
const scriptUrl = 'https://js.stripe.com/clover/stripe.js';
let scriptLoad: Promise<NonNullable<StripeWindow['Stripe']>> | undefined;

function loadStripe() {
  const stripeWindow = window as StripeWindow;
  if (stripeWindow.Stripe) return Promise.resolve(stripeWindow.Stripe);
  return (scriptLoad ??= new Promise<NonNullable<StripeWindow['Stripe']>>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = scriptUrl;
    const nonce = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.content;
    if (nonce) script.nonce = nonce;
    function failed() {
      script.remove();
      reject(new Error('Stripe.js is unavailable'));
    }
    script.onload = () => {
      if (stripeWindow.Stripe) resolve(stripeWindow.Stripe);
      else failed();
    };
    script.onerror = failed;
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    scriptLoad = undefined;
    throw error;
  }));
}

export type CardHandoff = { id: string; publishableKey: string; clientSecret: string };
type CardAttempt = () => Promise<boolean>;
type CardState =
  | { kind: 'loading' | 'unavailable' | 'check' }
  | { kind: 'card' | 'authenticate'; attempt: CardAttempt };

export function StripeCardSetup({
  handoff,
  origin,
  busy,
  onSubmit,
  onCheck,
}: {
  handoff: CardHandoff;
  origin: BuyerCurrentOrigin;
  busy: boolean;
  onSubmit: (attempt: CardAttempt) => void;
  onCheck: () => void;
}) {
  const targetId = useId();
  const headingId = useId();
  const [state, setState] = useState<CardState>({ kind: 'loading' });
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    const target = document.getElementById(targetId);
    let active = true;
    let card: CardElement | undefined;
    const current = () => active && origin.isCurrent();
    const retire = () => {
      active = false;
      card?.destroy();
      card = undefined;
    };
    const stop = origin.onRetire(retire);
    void (async () => {
      if (!target || !current()) return;
      const Stripe = await loadStripe();
      if (!current()) return;
      const locale = getLocale();
      const stripe = Stripe(handoff.publishableKey, {
        locale: locale === 'zh-Hans' ? 'zh' : locale === 'zh-Hant' ? 'zh-HK' : locale,
      });
      const status = await stripe.retrieveSetupIntent(handoff.clientSecret);
      if (!current()) return;
      if (status.error || !status.setupIntent) {
        setState({ kind: 'unavailable' });
        return;
      }
      const attempt = async () => {
        if (!current()) return false;
        const result = await stripe.confirmCardSetup(
          handoff.clientSecret,
          card ? { payment_method: { card } } : undefined,
        );
        return !result.error && !!result.setupIntent;
      };
      switch (status.setupIntent.status) {
        case 'requires_payment_method': {
          card = stripe.elements().create('card', { hidePostalCode: false });
          card.on('ready', () => {
            if (current()) setState({ kind: 'card', attempt });
          });
          card.on('change', ({ complete }) => {
            if (current()) setComplete(complete);
          });
          card.mount(target);
          break;
        }
        case 'requires_action':
        case 'requires_confirmation':
          setState({ kind: 'authenticate', attempt });
          break;
        default:
          setState({ kind: 'check' });
      }
    })().catch(() => {
      if (current()) setState({ kind: 'unavailable' });
    });
    return () => {
      stop();
      retire();
    };
  }, [targetId, handoff, origin]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy && (state.kind === 'authenticate' || (state.kind === 'card' && complete))) onSubmit(state.attempt);
  }

  return (
    <form className="space-y-3" onSubmit={submit} aria-busy={busy || state.kind === 'loading'}>
      <p id={headingId} className={state.kind === 'card' ? 'font-medium' : 'sr-only'}>
        {m.payment_methods_card_details()}
      </p>
      <div
        id={targetId}
        role="group"
        aria-labelledby={headingId}
        className={
          state.kind === 'card' || state.kind === 'loading'
            ? 'min-h-11 rounded-md border border-input bg-white p-3 text-neutral-950 focus-within:ring-2 focus-within:ring-ring'
            : 'hidden'
        }
      />
      {state.kind === 'loading' ? <p role="status">{m.payment_methods_loading_card()}</p> : null}
      {state.kind === 'unavailable' ? <p role="alert">{m.payment_methods_card_check_error()}</p> : null}
      <div className="flex flex-wrap gap-3">
        {state.kind === 'card' || state.kind === 'authenticate' ? (
          <Button className="ui-control" type="submit" disabled={busy || (state.kind === 'card' && !complete)}>
            {state.kind === 'authenticate' ? m.payment_methods_authenticate() : m.payment_methods_save_card()}
          </Button>
        ) : null}
        <Button className="ui-control" type="button" variant="outline" disabled={busy || state.kind === 'loading'} onClick={onCheck}>
          {m.payment_methods_check_setup()}
        </Button>
      </div>
    </form>
  );
}
