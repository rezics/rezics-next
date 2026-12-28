import { createFileRoute, notFound } from '@tanstack/react-router';
import { messagingId } from '../messaging/address';

export const Route = createFileRoute('/messages/$conversationId')({
  beforeLoad: ({ params }) => {
    if (!messagingId(params.conversationId)) throw notFound();
  },
});
