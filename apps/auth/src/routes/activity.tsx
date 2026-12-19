import { createFileRoute } from '@tanstack/react-router';
import { activityMessages } from '../activity-messages';
import { SecurityActivity } from '../activity-view';

export const Route = createFileRoute('/activity')({
  head: () => ({ meta: [{ title: `${activityMessages().heading} · REZICS` }] }),
  component: SecurityActivity,
});
