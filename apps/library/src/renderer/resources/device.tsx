import type {
  BindingLocation,
  BindingView,
  LibraryChoiceQuery,
  LibraryDesktopApi,
  LibraryRef,
  LibraryTarget,
} from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { CheckCircle2, CircleAlert, Ellipsis, ExternalLink, FolderSearch, Link2, Star, Unlink } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Failure, Pending, useAction, useCatalogueRead } from '../actions';
import { Checkout, DiscoverLocations, InstalledChoices, ReviewBinding, locationText, type Review } from './link';
import { PageList, targetLabel, useCurrentVisit } from './shared';

const status = {
  ready: 'Ready',
  unbound: 'Choose a location on this device.',
  ambiguous: 'Several copies match. Choose the one to use.',
  missing: 'Location missing. Reconnect the drive or locate the copy again.',
  replaced: 'Something else has replaced this copy. Review a replacement before opening.',
  changed: 'This choice changed. Check the resource and location again.',
  incompatible: 'This copy no longer matches. Choose a compatible one.',
  unavailable: 'Cannot check this choice. Check access and try again.',
  incomplete: 'Some copies could not be checked. Review the available choices.',
};

type Picker =
  | { kind: LibraryChoiceQuery['kind']; replace?: BindingView | undefined }
  | { kind: 'discover'; root: string };

export function DeviceTarget({
  api,
  destination,
  target,
  resourceName,
  onInspect,
  repository,
  offer,
  selected,
  setSelected,
  linked,
}: {
  api: LibraryDesktopApi;
  destination: LibraryRef;
  target: LibraryTarget;
  resourceName: string;
  onInspect: (location: BindingLocation) => void;
  repository: () => void;
  offer: BindingLocation | undefined;
  selected: string | undefined;
  setSelected: (id: string | undefined) => void;
  linked: () => void;
}) {
  const [picker, setPicker] = useState<Picker>();
  const [review, setReview] = useState<Review>();
  const [feedback, setFeedback] = useState('');
  const [version, setVersion] = useState(0);
  const [copies, setCopies] = useState(false);
  const visit = useCurrentVisit();
  const resolution = useRef<HTMLDivElement>(null);
  const focusChoice = useRef(false);
  const action = useAction();
  const localKind = target.kind === 'repository' ? 'folder' : target.kind;
  const web = localKind === 'link' || localKind === 'roblox';
  const direct = localKind === 'folder' || localKind === 'file';
  const selection = useMemo(
    () => ({ ref: destination, ...(selected && { bindingId: selected }) }),
    [destination, selected],
  );
  const resolved = useCatalogueRead(useCallback(() => api.resolve(selection), [api, selection, version]));
  const read = useCallback((cursor?: string) => api.list(destination, cursor), [api, destination, version]);
  const result = !resolved.pending && !resolved.error ? resolved.data : undefined;
  const ready = result?.status === 'ready' ? result : null;
  const showCopies = !web && (copies || (result && !ready && result.status !== 'unbound'));
  const chosen = ready?.binding?.id ?? selected;
  const inspect = !direct && !web;
  useLayoutEffect(() => {
    if (!focusChoice.current || resolved.pending) return;
    focusChoice.current = false;
    const box = resolution.current;
    if (box) (box.querySelector('button') ?? box).focus();
  }, [resolved.pending, selected, version]);
  const canLink =
    offer &&
    offer.kind === localKind &&
    (!ready || !('path' in ready.location) || !('path' in offer) || offer.path !== ready.location.path);

  async function choose(location: BindingLocation, label?: string, previous?: BindingView) {
    setPicker(undefined);
    setFeedback('');
    const association = await api.match(destination, location);
    if (!visit.current) return;
    if (!previous && association.state === 'multiple') {
      setCopies(true);
      setFeedback('Several links point to this copy. Choose the link to repair.');
      return;
    }
    if (!previous && (association.state === 'linked' || association.state === 'inherited')) {
      focusChoice.current = true;
      setSelected(association.id);
      if (location === offer) linked();
      setFeedback(
        association.state === 'inherited' ? 'Using the copy from the repository.' : 'Selected the existing link.',
      );
      setVersion((value) => value + 1);
      return;
    }
    const saved = previous ?? ('id' in association ? association : undefined);
    if (!saved) {
      setReview({ edit: { action: 'bind', ref: destination, location }, label });
      return;
    }
    if ('id' in association && association.state !== 'inherited' && association.id !== saved.id) {
      setCopies(true);
      throw new Error('This location belongs to another link. Select that copy or choose a different location.');
    }
    setReview({
      edit: { action: 'replace', id: saved.id, revision: saved.revision, location, ref: destination },
      previous: saved,
      ...(association.state !== 'linked' && { association: association.state }),
      label,
    });
  }
  function pick(replace?: BindingView) {
    if (web) return;
    if (!direct) {
      setPicker({ kind: localKind, replace });
      return;
    }
    void action.run(async () => {
      const location = await api.pick(localKind);
      if (location && visit.current) await choose(location, undefined, replace);
    });
  }
  function discover() {
    void action.run(async () => {
      const root = await api.pick('folder');
      if (visit.current && root?.kind === 'folder') setPicker({ kind: 'discover', root: root.path });
    });
  }
  function open() {
    if (!ready) return;
    setFeedback('');
    void action.run(async () => {
      // Hold the exact copy that was shown, even if another copy becomes preferred.
      const outcome = await api.open({ ...selection, ...(chosen && { bindingId: chosen }) });
      if (!visit.current) return;
      if (outcome.status === 'inspect') {
        if (chosen) setSelected(chosen);
        return onInspect(outcome.location);
      }
      if (outcome.status === 'cancelled') return;
      if (outcome.status === 'opened') {
        setFeedback(
          target.kind === 'roblox'
            ? 'Opened the Roblox page. Join from Roblox.'
            : web
              ? 'Opened the page in your browser.'
              : localKind === 'file'
                ? 'Revealed the file in its folder.'
                : 'Opened on this device.',
        );
        return;
      }
      if (chosen) setSelected(chosen);
      setVersion((value) => value + 1);
      throw new Error(
        outcome.status === 'changed'
          ? 'The destination changed. Check the selection before trying again.'
          : 'Cannot open this destination. Check access or choose another copy.',
      );
    });
  }
  function change(item: BindingView, command: 'remove' | 'prefer') {
    setReview({ edit: { ref: destination, action: command, id: item.id, revision: item.revision }, previous: item });
  }
  function refresh() {
    setFeedback('');
    setVersion((value) => value + 1);
  }
  return (
    <section className="resource-device stack" aria-label={web ? 'Web destination' : 'On this device'}>
      <div className="resource-resolution" ref={resolution} tabIndex={-1}>
        {resolved.pending ? (
          <Pending>Checking destination…</Pending>
        ) : resolved.error ? (
          <Failure error={resolved.error} retry={resolved.reload} />
        ) : ready ? (
          <>
            <div className="resource-ready">
              <div className="resource-source">
                <CheckCircle2 aria-hidden="true" />
                {web ? 'Ready to open' : 'Ready on this device'}
              </div>
              <Button disabled={action.pending} onClick={open}>
                <ExternalLink />
                {inspect
                  ? localKind === 'world'
                    ? 'View world'
                    : localKind === 'tool'
                      ? 'View tool'
                      : 'View game'
                  : web
                    ? 'Open page'
                    : localKind === 'file'
                      ? 'Show in folder'
                      : 'Open folder'}
              </Button>
            </div>
            <p className="resource-location" dir="auto">
              {ready.location.kind === 'url' ? ready.location.url : locationText(ready.location)}
            </p>
            {ready.binding && <Checkout item={ready.binding} />}
            {target.kind === 'roblox' && !feedback && <p className="muted">Roblox handles access and joining.</p>}
            {inspect && <p className="muted">Review the selected copy before starting it.</p>}
          </>
        ) : (
          result && (
            <p className="resource-source" role="status">
              {result.status !== 'unbound' && <CircleAlert aria-hidden="true" />}
              <span>
                {result.status === 'missing' && target.repositoryId
                  ? 'This component is missing. Check the repository or link the component directly.'
                  : status[result.status]}
              </span>
            </p>
          )
        )}
        {feedback && (
          <p role="status" className="muted">
            {feedback}
          </p>
        )}
        <Failure error={action.error} />
      </div>
      {showCopies && (
        <PageList name="linked copies" read={read} empty={<p className="muted">No linked copies here.</p>}>
          {(items) =>
            items.map((item) => {
              const derived = item.ref.resourceId !== destination.resourceId;
              return (
                <div className="resource-option" key={item.id}>
                  <div>
                    <p>
                      <bdi>{locationText(item.location)}</bdi>
                    </p>
                    <p className="muted">
                      {item.status[0]!.toUpperCase() + item.status.slice(1)}
                      {item.preferred && ' · Preferred'}
                      {derived && ' · From repository'}
                    </p>
                    <Checkout item={item} />
                  </div>
                  {item.status === 'ready' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.pending || item.id === chosen}
                      onClick={() => {
                        focusChoice.current = true;
                        setSelected(item.id);
                        setFeedback('');
                      }}
                    >
                      {item.id === chosen ? 'In use' : 'Select'}
                    </Button>
                  )}
                  {!derived && item.status !== 'ready' && (
                    <Button size="sm" disabled={action.pending} onClick={() => pick(item)}>
                      Repair
                    </Button>
                  )}
                  {derived ? (
                    <Button variant="ghost" size="sm" onClick={repository}>
                      Repository
                    </Button>
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon-sm" aria-label={'Manage ' + locationText(item.location)} />
                        }
                      >
                        <Ellipsis />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {!item.preferred && item.status === 'ready' && (
                          <DropdownMenuItem onClick={() => change(item, 'prefer')}>
                            <Star />
                            Make preferred
                          </DropdownMenuItem>
                        )}
                        {item.status === 'ready' && (
                          <DropdownMenuItem onClick={() => pick(item)}>
                            <Link2 /> Replace link
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => change(item, 'remove')} variant="destructive">
                          <Unlink />
                          Unlink
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              );
            })
          }
        </PageList>
      )}
      {!web && (
        <div className="actions">
          {canLink && (
            <Button variant="outline" disabled={action.pending} onClick={() => void action.run(() => choose(offer))}>
              Link offered {offer.kind}
            </Button>
          )}
          <Button
            size="sm"
            disabled={action.pending}
            variant={ready || showCopies || canLink ? 'outline' : 'default'}
            onClick={() => pick()}
          >
            <Link2 />
            {ready || showCopies ? 'Link another copy' : 'Choose ' + targetLabel(localKind)}
          </Button>
          {direct && (
            <Button size="sm" variant="ghost" disabled={action.pending} onClick={discover}>
              <FolderSearch />
              Search folder
            </Button>
          )}
          {ready && (
            <Button size="sm" variant="ghost" aria-expanded={copies} onClick={() => setCopies(!copies)}>
              {copies ? 'Hide copies' : 'Manage copies'}
            </Button>
          )}
          {selected && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelected(undefined);
                setFeedback('');
              }}
            >
              Clear selection
            </Button>
          )}
        </div>
      )}
      {picker?.kind === 'discover' ? (
        <DiscoverLocations
          api={api}
          root={picker.root}
          destination={destination}
          choose={(location) => void action.run(() => choose(location))}
          close={() => setPicker(undefined)}
        />
      ) : (
        picker && (
          <InstalledChoices
            api={api}
            kind={picker.kind}
            choose={(location, label) => void action.run(() => choose(location, label, picker.replace))}
            close={() => setPicker(undefined)}
          />
        )
      )}
      {review && (
        <ReviewBinding
          api={api}
          review={review}
          title={resourceName + ' / ' + target.name}
          close={() => {
            setReview(undefined);
            refresh();
          }}
          done={(id) => {
            setReview(undefined);
            focusChoice.current = true;
            const edit = review.edit;
            if ('location' in edit && edit.location === offer) linked();
            if (edit.action !== 'remove' || edit.id === selected) setSelected(id);
            setFeedback(
              edit.action === 'remove'
                ? 'Unlinked this copy. Files are unchanged.'
                : edit.action === 'prefer'
                  ? 'Preferred copy updated.'
                  : 'Device link saved.',
            );
            setVersion((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
