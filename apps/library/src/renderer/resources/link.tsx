import type {
  BindingAssociation,
  BindingCandidate,
  BindingEdit,
  BindingLocation,
  BindingMatch,
  BindingView,
  LibraryChoice,
  LibraryChoiceQuery,
  LibraryDesktopApi,
  LibraryRef,
} from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { DialogFooter } from '@rezics/ui/shadcn/dialog';
import { ArrowLeft, GitBranch } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Failure, Pending, useAction, useCatalogueRead } from '../actions';
import { Identifier } from '../identifier';
import { PageList, ResourceDialog, SearchField, scopeName, targetLabel, useCurrentVisit, useSearch } from './shared';

export function locationText(location: BindingLocation) {
  if ('path' in location) return location.path;
  return location.kind === 'world' ? location.world + ' · ' + location.instanceId : location.instanceId;
}

export function Checkout({ item }: { item: Pick<BindingView, 'branch' | 'commit'> }) {
  return item.branch || item.commit ? (
    <span className="resource-source">
      <GitBranch aria-hidden="true" />
      {item.branch && <bdi>{item.branch}</bdi>}
      {item.commit && <Identifier label="Commit" value={item.commit} />}
    </span>
  ) : null;
}

type CandidateProps = {
  api: LibraryDesktopApi;
  choose: (location: BindingLocation, label?: string) => void;
  close: () => void;
};

const discoveryReasons: Partial<Record<BindingMatch, string>> = {
  component: 'Matches the component path',
  name: 'Similar name',
};

const associationText: Partial<Record<BindingAssociation['state'], string>> = {
  linked: 'Already linked',
  inherited: 'From the linked repository',
  moved: 'Original copy found at a new location',
  replaced: 'Different copy at the saved location',
  changed: 'Target changed since linking',
  multiple: 'Multiple links to this copy',
};

const associationAction: Record<BindingAssociation['state'], string> = {
  linked: 'Select',
  inherited: 'Select',
  moved: 'Review move',
  replaced: 'Review replacement',
  changed: 'Review change',
  multiple: 'Manage copies',
  new: 'Review',
};

function inside(root: string, location: BindingLocation) {
  const path = locationText(location);
  if (path === root) return 'Selected folder';
  if (path.startsWith(root) && /[\\/]/u.test(path.charAt(root.length))) return path.slice(root.length + 1);
  return path;
}

export function DiscoverLocations({
  api,
  root,
  destination,
  choose,
  close,
}: CandidateProps & { root: string; destination: LibraryRef }) {
  const read = useCallback((cursor?: string) => api.discover(destination, root, cursor), [api, destination, root]);
  return (
    <ResourceDialog title="Search this folder" description={<bdi>{root}</bdi>} close={close}>
      <div className="resource-body">
        <PageList
          read={read}
          forwardOnly
          name="possible locations"
          empty={<p>No candidates here. Choose a location directly or search a different folder.</p>}
        >
          {(items) =>
            items.map((item: BindingCandidate, index) => (
              <div className="resource-option" key={index}>
                <div>
                  <bdi>{inside(root, item.location)}</bdi>
                  <p className="muted">
                    {item.association && item.association !== 'new'
                      ? associationText[item.association]
                      : [item.evidence, item.match && discoveryReasons[item.match]].filter(Boolean).join(' · ')}
                  </p>
                  <Checkout item={item} />
                </div>
                <Button variant="outline" onClick={() => choose(item.location)}>
                  {associationAction[item.association ?? 'new']}
                </Button>
              </div>
            ))
          }
        </PageList>
      </div>
    </ResourceDialog>
  );
}

export function InstalledChoices({ api, kind, choose, close }: CandidateProps & { kind: LibraryChoiceQuery['kind'] }) {
  const [instance, setInstance] = useState<LibraryChoice>();
  const { query, text, setText } = useSearch();
  const step = kind === 'world' && !instance ? 'minecraft' : kind;
  const instanceId = instance && 'instanceId' in instance.location ? instance.location.instanceId : undefined;
  const read = useCallback(
    (cursor?: string) =>
      api.choices({
        kind: step,
        ...(query && { query }),
        ...(instanceId && { instanceId }),
        ...(cursor && { cursor }),
      }),
    [api, step, query, instanceId],
  );
  const label = targetLabel(step);
  function select(item: LibraryChoice) {
    if (kind === 'world' && !instance) {
      setInstance(item);
      setText('');
    } else choose(item.location, [instance?.name, item.name, item.detail].filter(Boolean).join(' · '));
  }
  return (
    <ResourceDialog
      title={'Choose ' + (step === 'game' ? 'an ' : 'a ') + label}
      close={close}
      description={
        kind === 'world' && !instance
          ? 'Choose the Minecraft instance first, then a world from that instance.'
          : 'Review the link before saving it on this device.'
      }
    >
      <div className="stack resource-body">
        {instance && (
          <Button
            className="self-start"
            variant="ghost"
            onClick={() => {
              setInstance(undefined);
              setText('');
            }}
          >
            <ArrowLeft />
            <bdi>{instance.name}</bdi>
          </Button>
        )}
        <SearchField label={'Search ' + label + 's'} value={text} onChange={setText} />
        <PageList
          key={step}
          read={read}
          name={label + 's'}
          empty={<p>{query ? 'Try another name.' : 'No choices available. Check the installation in Launcher.'}</p>}
        >
          {(items) =>
            items.map((item, index) => (
              <div className="resource-option" key={index}>
                <div>
                  <strong>
                    <bdi>{item.name}</bdi>
                  </strong>
                  {item.detail && <p className="muted">{item.detail}</p>}
                  <p className="muted">
                    <bdi>{locationText(item.location)}</bdi>
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => select(item)}>
                  {kind === 'world' && !instance ? 'View worlds' : 'Review'}
                </Button>
              </div>
            ))
          }
        </PageList>
      </div>
    </ResourceDialog>
  );
}

export type Review = {
  edit: BindingEdit;
  previous?: Pick<BindingView, 'id' | 'revision' | 'location' | 'branch' | 'commit'>;
  association?: BindingAssociation['state'];
  label?: string | undefined;
};

const reviewText = {
  bind: ['Link this device', 'Save link', 'Only this device will use this location. No files will change.'],
  replace: [
    'Replace device link',
    'Replace link',
    'Check the new location. The previous link stays in place if the repair fails.',
  ],
  prefer: ['Set preferred copy', 'Use by default', 'Use this copy when no other copy has been selected.'],
  remove: ['Unlink this copy', 'Unlink', 'Your files and installation will stay in place.'],
};

export function ReviewBinding({
  api,
  review,
  title,
  close,
  done,
}: {
  api: LibraryDesktopApi;
  review: Review;
  title: string;
  close: () => void;
  done: (id?: string) => void;
}) {
  const { edit, previous, label, association } = review;
  const [heading, button, description] = reviewText[edit.action];
  const plan = useCatalogueRead(useCallback(() => api.plan([edit]), [api, edit]));
  const action = useAction();
  const visit = useCurrentVisit();
  const [stale, setStale] = useState(false);
  const evidence = plan.data?.evidence?.[0];
  async function apply() {
    if (!plan.data) return;
    const [outcome] = await api.apply(plan.data.planId);
    if (!visit.current) return;
    if (outcome?.status === 'stale') {
      setStale(true);
      return;
    }
    if (!outcome || outcome.status === 'failed')
      throw new Error('Could not save the link change. Retry this review or cancel to check the current location.');
    done(outcome.status === 'removed' ? undefined : outcome.id);
  }
  return (
    <ResourceDialog close={close} title={heading} busy={action.pending} description={description}>
      <div className="stack resource-body">
        <div>
          <h3>
            <bdi>{title}</bdi>
          </h3>
          <p className="muted">{scopeName(edit.ref.scope)}</p>
        </div>
        {association && associationText[association] && (
          <p role="status">
            <strong>{associationText[association]}</strong>
          </p>
        )}
        {previous && (
          <div>
            <p className="muted">{edit.action === 'replace' ? 'Current location' : 'Location'}</p>
            <bdi>{locationText(previous.location)}</bdi>
            <Checkout item={previous} />
          </div>
        )}
        {'location' in edit && (
          <div>
            <p className="muted">{edit.action === 'replace' ? 'New location' : 'Location'}</p>
            {label && (
              <p>
                <bdi>{label}</bdi>
              </p>
            )}
            <bdi>{locationText(edit.location)}</bdi>
          </div>
        )}
        {plan.pending ? <Pending>Checking this choice…</Pending> : <Failure error={plan.error} retry={plan.reload} />}
        {evidence && (
          <div>
            <p>{evidence.evidence}</p>
            <Checkout item={evidence} />
          </div>
        )}
        {stale && (
          <p role="alert">
            The location or resource changed. Close this review, check the latest state and choose again.
          </p>
        )}
        <Failure error={action.error} />
      </div>
      <DialogFooter>
        <Button disabled={action.pending} variant="outline" onClick={close}>
          {stale ? 'Close' : 'Cancel'}
        </Button>
        <Button
          disabled={stale || !plan.data || plan.pending || !!plan.error || action.pending}
          variant={edit.action === 'remove' ? 'destructive' : 'default'}
          onClick={() => void action.run(apply)}
        >
          {action.pending ? 'Saving…' : action.error ? 'Retry' : button}
        </Button>
      </DialogFooter>
    </ResourceDialog>
  );
}
