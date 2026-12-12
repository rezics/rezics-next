import { visualNovelJournalLabels } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useState } from 'react';
import type {
  Collection,
  Journal,
  Manifest,
  Profile,
  ProfileChoice,
  ProfileIndex,
  ProfileReview,
  ProfileSelection,
} from '../shared/profiles-cloud';
import { Failure, useAction } from './actions';
import { privateSaveKind } from '../shared/saves-cloud';
import type { CloudProps } from './cloud-props';
import { ConfirmAction } from './confirm-action';

function label(value: Profile) {
  return [value.label, value.edition, value.patch, value.kind, value.subjectId].filter(Boolean).join(' · ');
}

function ManifestSummary({ value }: { value: Manifest }) {
  return (
    <div className="grid gap-2">
      <p>
        {value.game} {value.version} · {value.loader} {value.loaderVersion}
      </p>
      <ol className="grid list-decimal gap-2 pl-5">
        {value.artifacts.map((file) => (
          <li key={file.id}>
            <bdi>{file.id}</bdi> {file.version} · {file.source} {file.releaseId}
            {!file.id.startsWith('provider.') && (file.enabled ? ' · Enabled' : ' · Disabled')}
            {file.requires.length > 0 && <p>Requires {file.requires.join(', ')}</p>}
            <code className="muted select-all text-xs">
              SHA-{file.digest.length * 4} {file.digest}
            </code>
          </li>
        ))}
      </ol>
    </div>
  );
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
                {profile && label(profile)} <code>{id}</code>
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Compare({ review, index }: { review: ProfileReview; index: ProfileIndex }) {
  return (
    <div className="grid gap-3 text-sm wrap-anywhere">
      {review.profile && <p>{label(review.profile)}</p>}
      <p className="muted">
        {review.id} · Cloud revision {review.revision}
      </p>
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
      {review.kind === 'mods' && (
        <p>Check each source and licence before obtaining missing files. Nothing is downloaded or installed here.</p>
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
            {review.kind === 'profile' && review[side] && <bdi>{label(review[side])}</bdi>}
            {review.kind === 'collection' && review[side] && <CollectionSummary value={review[side]} index={index} />}
            {review.kind === 'journal' && review[side] && <JournalSummary value={review[side]} review={review} />}
            {review.kind === 'mods' && review[side] && <ManifestSummary value={review[side]} />}
          </section>
        ))}
      </div>
      {review.warnings.map((warning, i) => (
        <p key={i}>{warning}</p>
      ))}
      {review.kind === 'mods' && review.adjustment && (
        <pre className="whitespace-pre-wrap">Next change · {review.adjustment}</pre>
      )}
      {review.kind === 'mods' && review.local && review.remote && !review.adjustment && !review.warnings.length && (
        <p>The installed artifacts, enabled mods and load order agree.</p>
      )}
    </div>
  );
}

function Choices({
  index,
  instance,
  review,
}: {
  index: ProfileIndex;
  instance: CloudProps['instance'];
  review: (input: ProfileSelection) => void;
}) {
  const instanceId = instance?.id ?? '';
  const linked = index.links.find((row) => row.instanceId === instanceId);
  const id = linked?.profileId ?? '';
  const current = index.profiles.find((row) => row.id === id)?.value;
  const [recoverId, setRecoverId] = useState('');
  const [name, setName] = useState(current?.label ?? '');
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
              <span className="muted">{id}</span>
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
                      <span className="muted text-xs">
                        {entry.id}
                        {owner && ' · Linked on this computer'}
                      </span>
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
            <NativeDisclosure label="Recover a profile from a cloud backup">
              <p className="muted">
                {linked
                  ? 'Check the linked ID against Account storage in Cloud saves.'
                  : 'Paste the profile ID from Account storage in Cloud saves.'}{' '}
                Use an installation of the same edition. This step leaves the save untouched.
              </p>
              <label>
                Backup profile ID
                <Input
                  maxLength={36}
                  readOnly={!!linked}
                  value={id || recoverId}
                  onChange={(event) => setRecoverId(event.target.value.trim())}
                />
              </label>
              <label>
                Recovered profile name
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
                variant="outline"
                disabled={!name.trim() || !(id || recoverId)}
                onClick={() =>
                  review({
                    kind: 'profile',
                    id: id || recoverId,
                    instanceId,
                    draft: { label: name, edition, patch },
                  })
                }
              >
                Review recovery
              </Button>
            </NativeDisclosure>
          )}
          {(!linked || current) && (
            <NativeDisclosure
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
                {local ?? remote}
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
  adjust: 'Apply next change',
};

export function CloudPanel({ accountId, instance, api, refresh }: CloudProps) {
  const [index, setIndex] = useState<ProfileIndex>();
  const [review, setReview] = useState<ProfileReview>();
  const [message, setMessage] = useState('');
  const action = useAction();
  useEffect(() => {
    if (review?.kind !== 'journal' || !review.notes) return;
    const hide = () => setReview(undefined);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, [review]);
  const load = async () => setIndex(await api.listPortableProfiles(accountId, instance?.id ?? null));
  const decide = async (choice: ProfileChoice) => {
    if (!review) return;
    const result = await api.applyPortableProfile(accountId, review.key, choice);
    setMessage(result);
    setReview(undefined);
    setIndex(undefined);
    refresh();
    await load();
  };
  return (
    <section className="grid min-w-0 gap-3" aria-label="Game profiles">
      <div className="section-heading">
        <h2>Game profiles</h2>
        {!review && (
          <Button size="sm" variant="outline" disabled={action.pending} onClick={() => void action.run(load)}>
            {index ? 'Refresh profiles' : 'Read private profiles'}
          </Button>
        )}
      </div>
      {!index && (
        <p className="muted">Match each installation to a private copy. Sharing a Subject never joins two editions.</p>
      )}
      {message && <p role="status">{message}</p>}
      <Failure error={action.error} />
      {action.pending && <p role="status">Reading and comparing copies…</p>}
      {index && !review && (
        <fieldset disabled={action.pending} className="min-w-0">
          <Choices
            instance={instance}
            index={index}
            review={(input) =>
              void action.run(async () => {
                setMessage('');
                const next = await api.reviewPortableProfile(accountId, input);
                if (next.kind !== 'journal' || !next.notes || document.hasFocus()) setReview(next);
              })
            }
          />
        </fieldset>
      )}
      {index && review && (
        <>
          <Compare review={review} index={index} />
          <div className="actions">
            <Button variant="ghost" disabled={action.pending} onClick={() => setReview(undefined)}>
              Back
            </Button>
            {review.choices.map((choice) =>
              choice === 'remove' ? (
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
                  confirm={() => decide(choice)}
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
