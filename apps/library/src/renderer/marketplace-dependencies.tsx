import {
  satisfiesExtensionVersion,
  type ExtensionDependency,
  type ExtensionDependencyPlan,
  type ExtensionReview,
  type ResolvedDependency,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { marketplaceExamples } from '../shared/marketplace';

export type DependencyActions = {
  state: WorkbenchState;
  locked: boolean;
  online: boolean;
  included: ((dependency: ExtensionDependency) => void) | undefined;
  chooseFile: (dependency: ExtensionDependency) => void;
  useHint: (dependency: ExtensionDependency) => void;
  inspect: (id: string) => void;
  update: (dependency: ExtensionDependency, installed: WorkbenchExtension) => void;
};

export function checkDependency(review: ExtensionReview, dependency: ExtensionDependency, repository?: string) {
  if (
    repository &&
    (review.source.kind !== 'github' || review.source.repository.toLowerCase() !== repository.toLowerCase())
  )
    throw new Error('This release is from a different repository. Check the GitHub hint.');
  const { id, version } = review.manifest;
  if (id !== dependency.id || !satisfiesExtensionVersion(version, dependency.version))
    throw new Error(
      'Expected ' + dependency.id + ' ' + dependency.version + '. This file provides ' + id + ' ' + version + '.',
    );
}

export function dependencyImpact(plan: ExtensionDependencyPlan | undefined) {
  return plan?.affected.length ? plan.affected.join(', ') + ' will stop working until the requirements are met.' : '';
}

const statusLabels = {
  ready: 'Ready',
  missing: 'Missing',
  disabled: 'Disabled',
  revoked: 'Revoked release',
  incompatible: 'Incompatible version',
  blocked: 'Waiting on another dependency',
  cycle: 'Dependency cycle',
} as const;

function Requirement({ item }: { item: ExtensionDependency }) {
  return (
    <>
      <code>
        {item.id} {item.version}
      </code>
      <span className="muted"> · {item.optional ? 'Optional' : 'Required'}</span>
      {item.github && <span className="muted"> · Unverified GitHub hint · {item.github}</span>}
    </>
  );
}

function Recovery({ dependency, actions }: { dependency: ResolvedDependency; actions: DependencyActions }) {
  const { id, version, github, status } = dependency;
  const { state, locked, included, online } = actions;
  const installed = state.extensions.find(({ manifest }) => manifest.id === id);
  const needsFile = status === 'missing' || status === 'incompatible' || status === 'revoked';
  const example =
    needsFile &&
    included &&
    marketplaceExamples.find((item) => item.id === id && satisfiesExtensionVersion(item.version, version));
  return (
    <div className="actions">
      {installed && (
        <Button size="sm" variant="outline" disabled={locked} onClick={() => actions.inspect(id)}>
          Inspect {id}
        </Button>
      )}
      {needsFile &&
        (installed?.source.kind === 'github' ? (
          <Button
            size="sm"
            variant="outline"
            disabled={locked || !online}
            aria-label={'Check for a compatible release of ' + id}
            onClick={() => actions.update(dependency, installed)}
          >
            Check for compatible release
          </Button>
        ) : (
          <>
            {example && included && (
              <Button size="sm" variant="outline" disabled={locked} onClick={() => included(dependency)}>
                Review included {example.name}
              </Button>
            )}
            {!installed &&
              github &&
              /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u.test(github) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={locked}
                  aria-label={'Use GitHub hint for ' + id}
                  onClick={() => actions.useHint(dependency)}
                >
                  Use GitHub hint
                </Button>
              )}
            <Button
              size="sm"
              variant="outline"
              disabled={locked}
              aria-label={'Choose matching file for ' + id}
              onClick={() => actions.chooseFile(dependency)}
            >
              Choose matching file
            </Button>
          </>
        ))}
    </div>
  );
}

function DependencyDetails({ plan, actions }: { plan: ExtensionDependencyPlan; actions?: DependencyActions }) {
  const { dependencies, changes, requiredBy, affected, blocked } = plan;
  const impact = dependencyImpact(plan);
  return (
    <div className="market-dependencies">
      {blocked && (
        <p className="font-semibold">
          {actions
            ? 'Activation blocked. Resolve the required dependencies to use this extension.'
            : 'This version will wait for the required dependencies before starting.'}
        </p>
      )}
      {dependencies.length > 0 && (
        <>
          <ul>
            {dependencies.map((item) => (
              <li key={item.id}>
                <div>
                  {changes?.added.some(({ id }) => id === item.id) && <Badge variant="secondary">Added</Badge>}{' '}
                  <Requirement item={item} />
                </div>
                <p>
                  {statusLabels[item.status]}
                  {item.installedVersion && ' · Installed ' + item.installedVersion}
                  {item.status === 'disabled' && ' · Enable the provider to use it.'}
                  {item.status === 'cycle' && ' · Choose a release that breaks the cycle.'}
                </p>
                {item.chain && item.chain.length > 2 && <p className="muted">{item.chain.join(' → ')}</p>}
                {actions && item.status !== 'ready' && <Recovery dependency={item} actions={actions} />}
              </li>
            ))}
          </ul>
          {dependencies.some((item) => item.optional) && (
            <p className="muted">Optional dependencies never block activation.</p>
          )}
        </>
      )}
      {changes && changes.removed.length > 0 && (
        <div>
          <h5 className="font-semibold">Removed requirements</h5>
          {changes.removed.map((item) => (
            <p key={item.id}>
              <Requirement item={item} />
            </p>
          ))}
        </div>
      )}
      {requiredBy.length > 0 && <p>Required directly by {requiredBy.join(', ')}.</p>}
      {affected.length > 0 && (
        <p className="font-semibold">
          {actions ? 'Disabling or removing this extension will also pause ' + affected.join(', ') + '.' : impact}
        </p>
      )}
    </div>
  );
}

export function hasDependencyDetails(plan: ExtensionDependencyPlan | undefined): plan is ExtensionDependencyPlan {
  return (
    !!plan &&
    Boolean(plan.dependencies.length || plan.changes?.removed.length || plan.requiredBy.length || plan.affected.length)
  );
}

export function DependencyReview({ plan }: { plan: ExtensionDependencyPlan | undefined }) {
  if (!hasDependencyDetails(plan)) return null;
  return (
    <section aria-label="Dependency review" className="grid gap-2 text-sm">
      <h4 className="font-semibold">Dependencies</h4>
      <DependencyDetails plan={plan} />
      {plan.dependencies.length > 0 && (
        <p className="muted">
          Review each dependency separately. Installing this extension never installs or enables another extension.
        </p>
      )}
    </section>
  );
}

export function InstalledDependencies({
  plan,
  actions,
}: {
  plan: ExtensionDependencyPlan | undefined;
  actions: DependencyActions;
}) {
  if (!hasDependencyDetails(plan)) return null;
  const details = <DependencyDetails plan={plan} actions={actions} />;
  if (plan.blocked) return details;
  const optional = plan.dependencies.filter((item) => item.optional && item.status !== 'ready').length;
  const summary = [
    'Dependencies',
    optional > 0
      ? optional + (optional === 1 ? ' optional dependency unavailable' : ' optional dependencies unavailable')
      : '',
    plan.requiredBy.length > 0 ? 'Required by ' + plan.requiredBy.length : '',
  ].filter(Boolean);
  return <NativeDisclosure label={summary.join(' · ')}>{details}</NativeDisclosure>;
}
