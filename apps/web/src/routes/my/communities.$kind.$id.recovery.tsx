import { createFileRoute, notFound } from '@tanstack/react-router';
import { safeParse } from 'valibot';
import { ContainerLifecyclePanel } from '../../community/container-lifecycle-controls';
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
    pageHead({ title: m.container_lifecycle_recovery(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ContainerRecoveryPage,
});

function ContainerRecoveryPage() {
  const target = Route.useLoaderData();
  const title = target.kind === 'realm' ? m.container_lifecycle_realm() : m.container_lifecycle_space();
  return (
    <article className="min-w-0 w-full max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">{m.container_lifecycle_recovery()}</h1>
      <ContainerLifecyclePanel target={target} title={title} recovery />
    </article>
  );
}
