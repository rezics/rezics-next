import { createFileRoute, notFound } from '@tanstack/react-router';
import { safeParse } from 'valibot';
import { ContainerRecoveryPage } from '../../community/container-recovery-page';
import { containerLifecycleTargetSchema } from '../../community/container-lifecycle-native';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/my/communities/$kind/$id/recovery')({
  beforeLoad: requireSignedIn,
  gcTime: 0,
  headers: () => ({ 'cache-control': 'private, no-store' }),
  loader: ({ params }) => {
    const target = safeParse(containerLifecycleTargetSchema, { kind: params.kind, id: params.id });
    if (!target.success) throw notFound();
    return target.output;
  },
  head: ({ match }) =>
    pageHead({ title: m.rw_claims_recovery(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RecoveryRoute,
});

function RecoveryRoute() {
  return <ContainerRecoveryPage target={Route.useLoaderData()} />;
}
