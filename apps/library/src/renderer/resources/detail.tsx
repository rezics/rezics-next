import {
  libraryLink,
  type BindingLocation,
  type LibraryDesktopApi,
  type LibraryRef,
  type LibraryResource,
  type LibrarySourcePage,
  type LibraryTarget,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Input } from '@rezics/ui/shadcn/input';
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  Ellipsis,
  ExternalLink,
  Link2,
  List,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Failure, Pending, useAction, useCatalogueRead } from '../actions';
import { Identifier } from '../identifier';
import { DeviceTarget } from './device';
import type { EditRequest } from './editor';
import {
  ChosenTeam,
  PageList,
  ResourceDialog,
  ResourceIcon,
  Source,
  resourceNames,
  targetIcons,
  targetNames,
  type ResourceContext,
} from './shared';
import { RepositoryName } from './targets';

function CopyLink({
  destination,
  revision,
  name,
  close,
}: {
  destination: LibraryRef;
  revision: number;
  name: string;
  close: () => void;
}) {
  const [mode, setMode] = useState(destination.revision ? 'exact' : 'current');
  const [feedback, setFeedback] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { scope, resourceId, targetId } = destination;
  const link = libraryLink({ scope, resourceId, ...(targetId && { targetId }), ...(mode === 'exact' && { revision }) });
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setFeedback('Link copied.');
    } catch {
      input.current?.select();
      setFeedback('Select and copy the link manually.');
    }
  }
  return (
    <ResourceDialog
      close={close}
      title={'Link to ' + name}
      description={
        scope === 'local'
          ? 'This link works only in this device profile.'
          : scope === 'personal'
            ? 'Personal links use the signed-in account. They do not grant access.'
            : 'Only team members with access can use this link. Local paths stay private.'
      }
    >
      <div className="resource-body stack">
        <ChoiceField
          label="Version"
          value={mode}
          onValueChange={(value) => {
            setFeedback('');
            setMode(value);
          }}
          items={[
            { value: 'current', label: 'Follow the latest version' },
            { value: 'exact', label: 'Require revision ' + revision },
          ]}
        />
        <Input
          ref={input}
          readOnly
          aria-label="Library link"
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
        <div className="actions">
          <Button onClick={() => void copy()}>
            <Copy /> Copy link
          </Button>
          <span role="status">{feedback}</span>
        </div>
      </div>
    </ResourceDialog>
  );
}

type DetailProps = Omit<ResourceContext, 'selected' | 'accountId'> & {
  selected: LibraryRef;
  copies: Record<string, string | undefined>;
  chooseCopy: (targetId: string, binding?: string) => void;
  edit: (request: EditRequest) => void;
  back: () => void;
  openRelated: (ref: LibraryRef) => void;
  offer: BindingLocation | undefined;
  accessChanged: (unavailable: boolean) => void;
  linked: () => void;
  revision: number;
};

export function ResourceDetail(props: DetailProps) {
  const { selected, api, back, accessChanged, revision, onSelect } = props;
  const { scope, resourceId } = selected;
  const {
    data: entry,
    error,
    pending,
    reload,
  } = useCatalogueRead(
    useCallback(
      async () => (await api.shelf({ scope, resourceId })).items[0],
      [scope, resourceId, api, revision, selected.revision, selected.targetId],
    ),
  );
  const [changed, setChanged] = useState(false);
  const data = entry?.item;
  const links = entry?.preview?.status === 'targets' ? entry.preview.linked : [];
  const unavailable = !pending && (!!error || !data);
  useEffect(() => {
    if (!pending) accessChanged(unavailable);
  }, [unavailable, pending, accessChanged]);
  const stale = selected.revision && selected.revision !== data?.revision;
  const removed = selected.targetId && !data?.targets.some((target) => target.id === selected.targetId);
  return (
    <article className="resource-detail stack" aria-label="Resource details" tabIndex={-1}>
      <div className="resource-back">
        <Button size="sm" variant="ghost" onClick={back}>
          <ArrowLeft /> Back
        </Button>
      </div>
      {changed && data && !pending && !error && (
        <p role="status">The destination changed. Check the new details before opening it.</p>
      )}
      {pending ? (
        <Pending>Opening resource…</Pending>
      ) : error ? (
        <Failure error={error} retry={reload} />
      ) : !data ? (
        <Failure error="Resource unavailable. Check your account or ask the owner for access." retry={reload} />
      ) : stale || removed ? (
        <div className="stack">
          <p role="alert">
            {stale
              ? 'Pinned revision ' +
                selected.revision +
                ' is unavailable. The current revision is ' +
                data.revision +
                '.'
              : 'This target has been removed. Choose another target on the resource.'}
          </p>
          <Button className="self-start" variant="outline" onClick={() => onSelect({ scope, resourceId })}>
            View current resource
          </Button>
        </div>
      ) : (
        <ResourceContent
          {...props}
          resource={data}
          links={links}
          recheck={reload}
          destinationChanged={() => {
            setChanged(true);
            reload();
          }}
        />
      )}
    </article>
  );
}

function ResourceContent({
  api,
  resource,
  links,
  selected,
  edit,
  onSelect,
  onInspect,
  renderActions,
  openRelated,
  recheck,
  destinationChanged,
  offer,
  copies,
  chooseCopy,
  linked,
}: DetailProps & {
  resource: LibraryResource;
  links: readonly string[];
  recheck: () => void;
  destinationChanged: () => void;
}) {
  const { scope, resourceId, targetId, revision } = selected;
  const [link, setLink] = useState<{ ref: LibraryRef; name: string }>();
  const target = targetId
    ? resource.targets.find((item) => item.id === targetId)
    : resource.targets.length === 1
      ? resource.targets[0]
      : undefined;
  const root = { scope, resourceId, ...(revision && { revision }) };
  const destination = useMemo(
    () => ({ scope, resourceId, ...(target && { targetId: target.id }), revision: resource.revision }),
    [scope, resourceId, target, resource.revision],
  );
  const team = useContext(ChosenTeam);
  const editable = scope !== 'organization:' + team.id || team.owner !== false;
  const actions = renderActions?.({ scope, resourceId }, resource);
  function command(mode: 'edit' | 'copy' | 'delete') {
    edit({ mode, scope, resource, ...(targetId && { targetId }) });
  }
  function repository() {
    if (target?.repositoryId) openRelated({ scope, resourceId: target.repositoryId });
  }
  return (
    <>
      <header className="resource-heading">
        <ResourceIcon kind={resource.kind} />
        <div>
          <h2>
            <bdi>{resource.name}</bdi>
          </h2>
          <div className="resource-meta">
            <Source scope={scope} compact /> · {resourceNames[resource.kind]}
            {revision && ' · Pinned revision ' + revision}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon" variant="ghost" aria-label="Resource actions" />}>
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto" align="end">
            <DropdownMenuItem onClick={() => setLink({ ref: root, name: resource.name })}>
              <Link2 />
              Copy resource link
            </DropdownMenuItem>
            {editable && (
              <DropdownMenuItem onClick={() => command('edit')}>
                <Pencil />
                Edit resource
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => command('copy')}>
              <CopyPlus />
              Copy to another library
            </DropdownMenuItem>
            {actions && (
              <>
                <DropdownMenuSeparator />
                {actions}
              </>
            )}
            {editable && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => command('delete')}>
                  <Trash2 />
                  Delete resource
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {target ? (
        <>
          <div className="resource-target-heading">
            {resource.targets.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => onSelect(root)}>
                <List /> All targets
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setLink({ ref: { ...root, targetId: target.id }, name: resource.name + ' / ' + target.name })
              }
            >
              <Link2 /> Copy target link
            </Button>
          </div>
          <TargetName item={target} />
          {target.repositoryId && (
            <div className="actions">
              <RepositoryName api={api} scope={scope} id={target.repositoryId} />
              <Button size="sm" variant="outline" onClick={repository}>
                View repository
              </Button>
            </div>
          )}
          {target.kind === 'repository' && target.url && (
            <SourcePage
              api={api}
              changed={destinationChanged}
              source="repository"
              destination={destination}
              address={target.url}
            />
          )}
          <DeviceTarget
            key={target.id}
            api={api}
            destination={destination}
            resourceName={resource.name}
            target={target}
            onInspect={onInspect}
            repository={repository}
            offer={offer}
            selected={copies[target.id]}
            setSelected={(binding) => chooseCopy(target.id, binding)}
            linked={linked}
          />
        </>
      ) : resource.targets.length ? (
        <section className="resource-targets">
          <h3>Targets</h3>
          {resource.targets.map((item) => (
            <Button
              key={item.id}
              variant="ghost"
              className="resource-row"
              onClick={() => onSelect({ ...root, targetId: item.id })}
            >
              <TargetName item={item} />
              {links.includes(item.id) && (
                <span className="resource-linked">
                  <Link2 aria-hidden="true" /> Linked here
                </span>
              )}
              <ChevronRight aria-hidden="true" />
            </Button>
          ))}
        </section>
      ) : !editable ? (
        <p className="muted">This resource has no targets yet. A team owner can add one.</p>
      ) : (
        <div className="stack">
          <p className="muted">Add a target to open a page, file, game or tool from here.</p>
          <Button className="self-start" variant="outline" onClick={() => command('edit')}>
            <Pencil />
            Edit resource
          </Button>
        </div>
      )}
      {resource.kind === 'repository' && (
        <RepositoryUsage api={api} resource={resource} scope={scope} openRelated={openRelated} recheck={recheck} />
      )}
      {resource.description && (
        <p className="resource-description" dir="auto">
          {resource.description}
        </p>
      )}
      {!!resource.tags?.length && (
        <ul className="resource-tags" aria-label="Tags">
          {resource.tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
      )}
      {resource.subjectId && (
        <SourcePage
          api={api}
          changed={destinationChanged}
          source="catalogue"
          destination={destination}
          address={resource.subjectId}
        />
      )}
      {link && (
        <CopyLink
          destination={link.ref}
          name={link.name}
          revision={resource.revision}
          close={() => setLink(undefined)}
        />
      )}
    </>
  );
}

function RepositoryUsage({
  api,
  resource,
  scope,
  openRelated,
  recheck,
}: Pick<DetailProps, 'api' | 'openRelated'> & {
  resource: LibraryResource;
  scope: LibraryRef['scope'];
  recheck: () => void;
}) {
  const [show, setShow] = useState(false);
  const read = useCallback(
    (cursor?: string) =>
      api.find({
        scope,
        repositoryId: resource.id,
        limit: 8,
        ...(cursor && { cursor }),
      }),
    [api, scope, resource.id],
  );
  return (
    <>
      <Button variant="outline" size="sm" className="self-start" onClick={() => setShow(true)}>
        <List /> See where used
      </Button>
      {show && (
        <ResourceDialog title="Used by" description={<bdi>{resource.name}</bdi>} close={() => setShow(false)}>
          <div className="resource-body">
            <PageList
              read={read}
              name="related resources"
              onFailure={recheck}
              empty={<p>No other resources in this library use this repository.</p>}
            >
              {(items) =>
                items.map((item) => (
                  <section key={item.id} className="resource-targets">
                    <h3 className="actions">
                      <bdi>{item.name}</bdi>
                      <Identifier value={item.id} peers={items.map((entry) => entry.id)} />
                    </h3>
                    {item.targets
                      .filter((part) => part.repositoryId === resource.id)
                      .map((part) => (
                        <Button
                          key={part.id}
                          className="resource-row"
                          variant="ghost"
                          onClick={() => {
                            setShow(false);
                            openRelated({ scope, resourceId: item.id, targetId: part.id, revision: item.revision });
                          }}
                        >
                          <TargetName item={part} />
                          <ChevronRight aria-hidden="true" />
                        </Button>
                      ))}
                  </section>
                ))
              }
            </PageList>
          </div>
        </ResourceDialog>
      )}
    </>
  );
}

function SourcePage({
  api,
  changed,
  source,
  destination,
  address,
}: {
  api: LibraryDesktopApi;
  source: LibrarySourcePage;
  changed(): void;
  destination: LibraryRef;
  address: string;
}) {
  const action = useAction();
  const catalogue = source === 'catalogue';
  function open() {
    void action.run(async () => {
      const result = await api.page(destination, source);
      if (result.status === 'changed') changed();
      if (result.status === 'unavailable') throw new Error('Check access and try again.');
    });
  }
  return (
    <div>
      <div className="actions muted">
        <Button size="sm" variant="outline" onClick={open} disabled={action.pending}>
          <ExternalLink /> {catalogue ? 'View in Catalogue' : 'View repository online'}
        </Button>
        <Identifier label={catalogue ? 'Catalogue Subject' : 'Repository URL'} value={address} full={!catalogue} />
      </div>
      <Failure error={action.error} />
    </div>
  );
}

function TargetName({ item }: { item: LibraryTarget }) {
  const Icon = targetIcons[item.kind];
  return (
    <span className="resource-target">
      <Icon aria-hidden="true" />
      <span>
        <strong>
          <bdi>{item.name}</bdi>
        </strong>
        {(targetNames[item.kind] !== item.name || item.relativePath) && (
          <span className="muted">{[targetNames[item.kind], item.relativePath].filter(Boolean).join(' · ')}</span>
        )}
      </span>
    </span>
  );
}
