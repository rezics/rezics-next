import { startFakeStripe } from '../../../../services/kernel/test/commerce/support/fake-stripe.ts';
import { currentNativeLifecycle } from './lifecycle.ts';

export function startNativeStripe() {
  const owner = currentNativeLifecycle();
  if (!owner) throw new Error('Native Stripe requires an active native test lifecycle');
  owner.assertOpen('start native Stripe');
  const stripe = startFakeStripe();
  let stopped = false;
  function stopStripe() {
    if (stopped) return;
    stopped = true;
    stripe.stop();
  }
  // A fixture may also close explicitly on startup failure or before the suite ends.
  owner.register({ label: 'native Stripe', close: stopStripe, force: stopStripe });
  return { stripe, stopStripe };
}
