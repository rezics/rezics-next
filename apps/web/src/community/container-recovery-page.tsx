import { PageHeading } from '../shell/page-heading';
import { m } from '../paraglide/messages.js';
import type { ContainerLifecycleAdapter, ContainerTarget } from './container-lifecycle';
import { ContainerLifecycleControls, ContainerLifecyclePanel } from './container-lifecycle-controls';
import { ClaimReturn } from './realm-claim-layout';

export function ContainerRecoveryPage({
  target,
  adapter,
}: {
  target: ContainerTarget;
  adapter?: ContainerLifecycleAdapter;
}) {
  const title = m.realm_resource_label();
  return (
    <article className="mx-auto min-w-0 w-full max-w-2xl space-y-5 pb-10 [overflow-wrap:anywhere]">
      <header className="space-y-2">
        <ClaimReturn />
        <PageHeading>{m.rw_claims_recovery()}</PageHeading>
      </header>
      {adapter ? (
        <ContainerLifecycleControls target={target} title={title} recovery adapter={adapter} />
      ) : (
        <ContainerLifecyclePanel target={target} title={title} recovery />
      )}
    </article>
  );
}
