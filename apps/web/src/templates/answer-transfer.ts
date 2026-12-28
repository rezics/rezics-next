import type { QueryClient } from '@tanstack/react-query';
import type { TemplateInvitation } from '../threads/template-intent';
import { postTransfer } from '../threads/post-transfer';

const transfers = postTransfer<TemplateInvitation>();
export const pendingAnswers = transfers.get;

export function transferAnswers(client: QueryClient, value: TemplateInvitation) {
  if (!value.inputs) {
    transfers.get(client)?.retire();
    return;
  }
  return transfers.offer(client, value);
}
