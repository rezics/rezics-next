import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import { ProfileRecovery } from './save-inventory';
import { kinds } from './library/model/library-model';
import { visualNovelJournalLabels } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ManifestSummary } from './mod-manifest';
import { ManualModCollection } from './manual-mod-collection';
import type {
  Collection,
  Journal,
  Profile,
  ProfileChoice,
  ProfileIndex,
  ProfileReview,
  ProfileSelection,
} from '../shared/profiles-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import { privateSaveKind } from '../shared/saves-cloud';
import type { CloudProps } from './cloud-props';
import { ConfirmAction } from './confirm-action';

function label(value: Profile) {
  return [value.label, value.edition, value.patch, kinds[value.kind]].filter(Boolean).join(' · ');
}

function JournalSummary({ value, review }: { value: Journal; review: Extract<ProfileReview, { kind: 'journal' }> }) {
  return (
    <div className="grid gap-2">
      <p>
        {visualNovelJournalLabels[value.status]} · {value.rating ? value.rating + '/10' : 'Unrated'}
      </p>
      {review.routes &&
        (value.routes.length ? (
          <ol>
            {value.routes.map((route) => (
              <li key={route.name}>
                {route.completed ? 'Finished' : 'Open'} · <bdi>{route.name}</bdi>
              </li>
            ))}
          </ol>
        ) : (
          <p>No routes</p>
        ))}
      {review.notes && (
        <p className="whitespace-pre-wrap">
          {value.notes === null ? 'No notes transferred' : value.notes || 'Empty notes'}
        </p>
      )}
    </div>
  );
}

function CollectionSummary({ value, index }: { value: Collection; index: ProfileIndex }) {
  const profiles = new Map(index.profiles.map((item) => [item.id, item.value]));
  const peers = identityPeers(
    value.mode === 'manual' ? value.members : [],
    (id) => id,
    (id) => [profiles.has(id) ? label(profiles.get(id)!) : null],
  );
  return (
    <div className="grid gap-1">
      <bdi>{value.title}</bdi>
      {value.mode === 'dynamic' ? (
        <div>
          Dynamic filters
          {Object.entries(value.filter).map(([key, field]) => (
            <p key={key}>
              {key} · {Array.isArray(field) ? field.join(', ') : String(field)}
            </p>
          ))}
        </div>
      ) : (
        <div>
          {value.members.length} linked games
          {value.members.map((id) => {
            const profile = profiles.get(id);
            return (
              <p key={id}>
                {profile ? label(profile) : 'Unavailable profile'}{' '}
                {(!profile || peers.has(id)) && <Identifier value={id} peers={peers.get(id)} label="Profile" />}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Compare({
  review,
  index,
  collect,
  pending,
}: {
  review: ProfileReview;
  index: ProfileIndex;
  collect(): void;
  pending: boolean;
}) {
  return (
    <div className="grid gap-3 text-sm wrap-anywhere">
      {review.profile && <p>{label(review.profile)}</p>}
      <p className="muted">Cloud revision {review.revision}</p>
      <NativeDisclosure label="Verify cloud record">
        <Identifier value={review.id} full label="Cloud record" />
      </NativeDisclosure>
      {review.kind === 'profile' && (
        <p>
          Installation · <bdi>{review.target}</bdi>
        </p>
      )}
      {review.kind === 'journal' && (
        <p>
          Replace status and rating{review.routes && ', routes'}
          {review.notes && ', and included notes'}. Other journal fields stay as they are.
        </p>
      )}
      {review.kind === 'mods' && review.requested > 0 && (
        <div className="grid min-w-0 justify-items-start gap-2">
          <p>
            {review.requested === 1
              ? 'One file differs or is missing.'
              : review.requested + ' files differ or are missing.'}{' '}
            Keep verified copies on this device and resume in Task Hub. No mods will be installed.
          </p>
          <Button disabled={pending} onClick={collect}>
            {commands.collect}
          </Button>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {(['local', 'remote'] as const).map((side) => (
          <section key={side} className="grid min-w-0 content-start gap-2 rounded-lg border p-3">
            <strong>{side === 'local' ? 'This computer' : 'Private cloud'}</strong>
            {!review[side] && (
              <p className="muted">
                {review.kind === 'profile' && side === 'local' ? 'No label changes' : 'No copy available'}
              </p>
            )}
            {review.kind === 'profile' && review[side] && (
              <>
                <bdi>{label(review[side])}</bdi>
                {review[side].subjectId && (
                  <NativeDisclosure label="Verify catalogue link">
                    <Identifier full label="Catalogue game" value={review[side].subjectId} />
                  </NativeDisclosure>
                )}
              </>
            )}
            {review.kind === 'collection' && review[side] && <CollectionSummary value={review[side]} index={index} />}
            {review.kind === 'journal' && review[side] && <JournalSummary value={review[side]} review={review} />}
            {review.kind === 'mods' && review[side] && <ManifestSummary value={review[side]} />}
          </section>
        ))}
      </div>
      {review.warnings.length > 0 && (
        <ul className="grid max-h-44 gap-1 overflow-auto" aria-label="Review warnings">
          {review.warnings.map((warning, i) => (
            <li key={i}>{warning}</li>
          ))}
        </ul>
      )}
      {review.kind === 'mods' && review.adjustment && (
        <pre
          className="max-h-80 overflow-auto rounded-md border p-3 whitespace-pre-wrap wrap-anywhere"
          tabIndex={0}
          aria-label="Reviewed loader changes"
        >
          {review.adjustment}
        </pre>
      )}
      {review.kind === 'mods' && review.local && review.remote && !review.adjustment && !review.warnings.length && (
        <p>The installed artifacts, enabled mods and load order agree.</p>
      )}
    </div>
  );
}

function Choices({
  api,
  index,
  instance,
  review,
}: {
  api: CloudProps['api'];
  index: ProfileIndex;
  instance: CloudProps['instance'];
  review: (input: ProfileSelection) => void;
}) {
  const instanceId = instance?.id ?? '';
  const linked = index.links.find((row) => row.instanceId === instanceId);
  const id = linked?.profileId ?? '';
  const current = index.profiles.find((row) => row.id === id)?.value;
  const peers = identityPeers(
    index.profiles,
    (row) => row.id,
    (row) => [label(row.value), index.links.some((link) => link.profileId === row.id)],
  );
  const collectionPeers = identityPeers(
    index.collections,
    (row) => row.id,
    (row) => [row.local ?? row.remote, !!row.local, !!row.remote],
  );
  const [name, setName] = useState(current?.label ?? instance?.name.slice(0, 80) ?? '');
  const [edition, setEdition] = useState(current?.edition ?? '');
  const [patch, setPatch] = useState(current?.patch ?? '');
  const [notes, setNotes] = useState(false);
  const [routes, setRoutes] = useState(false);
  return (
    <div className="grid min-w-0 gap-4">
      {instance && (
        <>
          {linked && (
            <div className="grid gap-2 wrap-anywhere">
              <strong>{current ? label(current) : 'Cloud profile unavailable'}</strong>
              {!current && <Identifier value={id} label="Profile" />}
              <div className="actions">
                <Button variant="outline" size="sm" onClick={() => review({ kind: 'profile', instanceId, id })}>
                  Review link
                </Button>
              </div>
            </div>
          )}
          {!linked && index.profiles.length > 0 && (
            <div className="grid gap-2">
              <h3>Use a profile from another computer</h3>
              {index.profiles.map((entry) => {
                const owner = index.links.find((row) => row.profileId === entry.id);
                return (
                  <div key={entry.id} className="section-heading">
                    <div className="grid min-w-0 gap-1 wrap-anywhere">
                      <bdi>{label(entry.value)}</bdi>
                      {peers.has(entry.id) && (
                        <Identifier value={entry.id} peers={peers.get(entry.id)} label="Profile" />
                      )}
                      {owner && <span className="muted text-xs">Linked on this computer</span>}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        review({ kind: 'profile', instanceId: owner?.instanceId ?? instanceId, id: entry.id })
                      }
                    >
                      {owner ? 'Review existing link' : 'Compare'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          {!current && privateSaveKind(instance) && (
            <ProfileRecovery instance={instance} inspect={api.inspectAccountStorage} index={index} review={review} />
          )}
          {(!linked || current) && (
            <NativeDisclosure
              name={'profile-label-' + instance.id}
              open={!linked && !index.profiles.length}
              label={linked ? 'Edit portable label' : 'Create a separate profile'}
            >
              <div className="mt-3 grid gap-2">
                <p className="muted">
                  Use a different profile for each installation. Keep paths and account details out of these fields.
                </p>
                <label>
                  Profile name
                  <Input maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label>
                  Edition
                  <Input maxLength={80} value={edition} onChange={(event) => setEdition(event.target.value)} />
                </label>
                <label>
                  Patch
                  <Input maxLength={80} value={patch} onChange={(event) => setPatch(event.target.value)} />
                </label>
                <Button
                  disabled={!name.trim()}
                  onClick={() =>
                    review({
                      kind: 'profile',
                      id,
                      instanceId,
                      draft: { label: name, edition, patch },
                    })
                  }
                >
                  Review profile
                </Button>
              </div>
            </NativeDisclosure>
          )}
          {current && instance.kind === 'visual-novel' && (
            <div className="grid gap-2">
              <h3>Reading journal</h3>
              <p className="muted">
                Compare status and rating. Route names and private notes stay hidden and unchanged unless selected.
              </p>
              <label className="flex items-center gap-2">
                <Checkbox checked={routes} onCheckedChange={setRoutes} />
                Include routes and checks
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={notes} onCheckedChange={setNotes} />
                Reveal and include private notes
              </label>
              <Button variant="outline" onClick={() => review({ kind: 'journal', id, instanceId, routes, notes })}>
                Compare journal
              </Button>
            </div>
          )}
          {current && instance.kind !== 'visual-novel' && (
            <div className="grid gap-2">
              <h3>Mod configuration</h3>
              <p className="muted">One manifest per profile. Choose the loader to compare. Close the game first.</p>
              {instance.minecraft ? (
                <Button
                  variant="outline"
                  onClick={() => review({ kind: 'mods', id, instanceId, loader: instance.minecraft!.loader })}
                >
                  Compare Minecraft mods
                </Button>
              ) : (
                <>
                  {index.loaders.map((loader) => (
                    <Button
                      key={loader.id}
                      variant="outline"
                      onClick={() => review({ kind: 'mods', id, instanceId, loader: loader.id })}
                    >
                      Compare {loader.title}
                    </Button>
                  ))}
                  <Button variant="ghost" onClick={() => review({ kind: 'mods', id, instanceId, loader: '' })}>
                    Check required loader and artifacts
                  </Button>
                </>
              )}
            </div>
          )}
        </>
      )}
      {index.collections.length > 0 && (
        <div className="grid gap-2">
          <h3>Player collections</h3>
          {index.collections.map(({ id, local, remote }) => (
            <div className="section-heading" key={id}>
              <div className="min-w-0 wrap-anywhere">
                {local ?? remote}{' '}
                {collectionPeers.has(id) && (
                  <Identifier value={id} peers={collectionPeers.get(id)} label="Collection" />
                )}
                <p className="muted">{local && remote ? 'Local and cloud' : local ? 'Local only' : 'Cloud only'}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => review({ kind: 'collection', id })}>
                Compare
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const commands: Record<ProfileChoice, string> = {
  push: 'Save to cloud',
  pull: 'Use cloud copy',
  link: 'Link installation',
  unlink: 'Disconnect locally',
  remove: 'Delete cloud record',
  adjust: 'Apply reviewed changes',
  collect: 'Collect missing files',
};

export function CloudPanel({ accountId, instance, api, refresh }: CloudProps) {
  const profiles = useRemote(
    useCallback(() => api.listPortableProfiles(accountId, instance?.id ?? null), [api, accountId, instance?.id]),
  );
  const index = profiles.error || profiles.pending ? undefined : profiles.data;
  const [review, setReview] = useState<ProfileReview>();
  const [collection, setCollection] = useState<{ job: string; selection: ProfileSelection }>();
  const [message, setMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review?.kind === 'mods' || collection) heading.current?.focus();
  }, [review, collection]);
  const action = useAction();
  useEffect(() => {
    if (review?.kind !== 'journal' || !review.notes) return;
    const hide = () => setReview(undefined);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, [review]);
  const compare = async (input: ProfileSelection) => {
    setMessage('');
    const next = await api.reviewPortableProfile(accountId, input);
    if (next.kind !== 'journal' || !next.notes || document.hasFocus()) setReview(next);
    setCollection(undefined);
  };
  const decide = async (choice: ProfileChoice) => {
    if (!review) return;
    const result = await api.applyPortableProfile(accountId, review.key, choice).catch((error: unknown) => {
      setReview(undefined);
      profiles.reload();
      throw error;
    });
    setReview(undefined);
    if (typeof result !== 'string') {
      if (instance && review.kind === 'mods' && review.remote)
        setCollection({
          job: result.job,
          selection: { kind: 'mods', id: review.id, instanceId: instance.id, loader: review.remote.loader },
        });
      return;
    }
    setMessage(result);
    profiles.reload();
    refresh();
  };
  return (
    <section className="grid min-w-0 gap-3" aria-label="Game profiles">
      <div className="section-heading">
        <h2 ref={heading} tabIndex={-1}>
          Game profiles
        </h2>
      </div>
      {message && <p role="status">{message}</p>}
      {profiles.pending && <Pending>Reading game profiles…</Pending>}
      <Failure error={profiles.error && 'Could not load game profiles. ' + profiles.error} retry={profiles.reload} />
      <Failure error={action.error} />
      {action.pending && <p role="status">Reading and comparing copies…</p>}
      {collection && (
        <>
          <div className="actions">
            <Button
              variant="outline"
              disabled={action.pending}
              onClick={() => void action.run(() => compare(collection.selection))}
            >
              Compare installed mods again
            </Button>
            <Button variant="ghost" disabled={action.pending} onClick={() => setCollection(undefined)}>
              Back to profiles
            </Button>
          </div>
          <p className="muted">
            Export local files for the usual import review. For managed mods, install the exact release from the
            original source to preserve its identity.
          </p>
          <ManualModCollection api={api} job={collection.job} />
        </>
      )}
      {index && !collection && (!review || review.kind === 'profile') && (
        <fieldset hidden={!!review} disabled={action.pending || !!review} className="min-w-0">
          {!instance && !index.collections.length && (
            <p className="muted">Choose an installation to manage game profiles.</p>
          )}
          <Choices
            key={JSON.stringify([accountId, instance?.id, index.links])}
            api={api}
            instance={instance}
            index={index}
            review={(input) => void action.run(() => compare(input))}
          />
        </fieldset>
      )}
      {index && review && (
        <>
          <Compare
            review={review}
            index={index}
            pending={action.pending}
            collect={() => void action.run(() => decide('collect'))}
          />
          <div className="actions">
            <Button variant="ghost" disabled={action.pending} onClick={() => setReview(undefined)}>
              Back
            </Button>
            {review.choices
              .filter((choice) => choice !== 'collect')
              .map((choice) =>
                choice === 'push' && review.kind === 'mods' && review.remote ? (
                  <ConfirmAction
                    key={choice}
                    disabled={action.pending}
                    label={commands.push}
                    title="Replace the cloud mod list?"
                    description="This replaces the profile’s saved mod list with this computer’s configuration. Other devices will use the new list when comparing mods."
                    confirm={() => action.run(() => decide(choice))}
                  />
                ) : choice === 'remove' ? (
                  <ConfirmAction
                    key={choice}
                    destructive
                    disabled={action.pending}
                    label={commands.remove}
                    title="Delete this private cloud record?"
                    description={
                      review.kind === 'journal'
                        ? 'This removes the entire cloud journal, including hidden routes and private notes. Local data stays in place.'
                        : 'Local data stays in place. Deleting a profile disconnects its local link. Other cloud records remain.'
                    }
                    confirm={() => action.run(() => decide(choice))}
                  />
                ) : (
                  <Button
                    key={choice}
                    variant="outline"
                    disabled={action.pending}
                    onClick={() => void action.run(() => decide(choice))}
                  >
                    {choice === 'push' && review.kind === 'profile' && !review.remote
                      ? 'Create and link'
                      : commands[choice]}
                  </Button>
                ),
              )}
          </div>
        </>
      )}
    </section>
  );
}
