import { notFound } from '@tanstack/react-router';
import { readPaymentMethods } from './actions';

export async function loadInitialPaymentMethods() {
  const initial = await readPaymentMethods();
  if (initial.kind === 'denied') throw notFound();
  if (initial.kind !== 'ready') throw new Error('Payment methods are unavailable');
  return initial;
}
