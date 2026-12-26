import { useMemo, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import type { Entry, Member, View } from '@rezics/vault';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { CancelPrompt, Failure, Field, Prompt, useClient, useFieldError, useTask, Value } from './ui';
import { access, emergency, items, kinds, security, text } from './messages';
import { folderPath, organization, type OrganizationView } from '@rezics/vault/view';
import { group, type Groups } from './model';
import { itemAddress } from './item-list';

function context(row: Entry, org: OrganizationView) {
  const { username, kind } = row.value;
  const url = itemAddress(row.value);
  const path = folderPath(org, org.places.get(row.item)?.folder)
    .map((part) => part.title)
    .join(' / ');
  return [kind === 'login' ? 'Account details' : kinds[kind], url, username, path, row.deleted && items.deleted]
    .filter(Boolean)
    .join(' · ');
}

function shareOptions(groups: Groups, org: OrganizationView) {
  const candidates = [...groups.values()]
    .filter((versions) => versions.length === 1 && !versions[0]!.invalid)
    .map((versions) => versions.find((row) => !row.deleted && !row.redacted && !row.destroyed))
    .filter((row): row is Entry => !!row);
  const titles = new Set<string>();
  const duplicates = new Set<string>([access.whole, access.select]);
  for (const { value } of candidates) {
    if (titles.has(value.title)) duplicates.add(value.title);
    titles.add(value.title);
  }
  const labels = candidates
    .map((row) => {
      const title = row.value.title;
      const label =
        duplicates.has(title) || row.value.account || row.value.kind === 'login'
          ? title + ' · ' + context(row, org)
          : title;
      return [row.item, label] as const;
    })
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  const ambiguous = new Map<string, number>();
  let match = 0;
  const options = new Map(
    labels.map(([item, label], index) => {
      if (labels[index - 1]?.[1] !== label) match = 0;
      if (match || labels[index + 1]?.[1] === label) {
        ambiguous.set(item, ++match);
        label = access.match(match) + ' · ' + label;
      }
      return [item, label] as const;
    }),
  );
  return { options, ambiguous };
}

function Target({
  groups,
  item,
  ambiguous,
  org,
}: {
  org: OrganizationView;
  groups: Groups;
  item: string | null;
  ambiguous: Map<string, number>;
}) {
  if (item === null) return <strong>{access.whole}</strong>;
  const versions = groups.get(item);
  const match = ambiguous.get(item);
  if (!versions) return <strong>{items.missing}</strong>;
  return (
    <div className="grid min-w-0 gap-1">
      {versions.map((row, index) => (
        <div key={row.id}>
          <strong>
            {match && access.match(match) + ' · '}
            {versions.length > 1 && items.version(index + 1) + ' · '}
            <bdi>{row.value.title}</bdi>
          </strong>
          <bdi className="block text-sm text-muted-foreground">{context(row, org)}</bdi>
          {row.value.kind === 'login' && (
            <p>Includes account fields, notes and attachments. Sign-in methods are separate.</p>
          )}
          {row.value.account && (
            <p>Only this method and its saved details are included. Other methods stay separate.</p>
          )}
          {row.value.kind === 'passkey' && (
            <p>The recipient can sign in with this passkey. Remove it at the website to stop future use.</p>
          )}
          {row.value.localOtp && <p>The setup key stays on this device.</p>}
        </div>
      ))}
      {match && (
        <NativeDisclosure label={access.checkItem}>
          <p className="mb-2 text-muted-foreground">{access.compareItem}</p>
          <Value label={items.id} value={item} />
        </NativeDisclosure>
      )}
    </div>
  );
}

function rights(member: Member) {
  return [member.write ? access.write : access.read, member.history ? access.history : access.future].join(' · ');
}

function Recipient({ member }: { member: Member }) {
  return (
    <NativeDisclosure label={access.checkRecipient}>
      <Value label={text.profile} value={member.id} />
    </NativeDisclosure>
  );
}

// The item title is not an identity. Recheck the exact versions and access epoch
// seen before recipient lookup, including any other grants that could still apply.
function reviewKey(view: View, item: string | null) {
  const { id, epoch, head } = view.directory;
  return JSON.stringify([
    id,
    view.name,
    epoch,
    item,
    item === null
      ? [head, view.latest]
      : view.heads
          .filter((row) => row.item === item)
          .map((row) => row.id)
          .sort(),
  ]);
}

type Review = { member: Member; remove: boolean; key: string };

function Consequences({ review, members }: { review: Review; members: Member[] }) {
  const { member, remove } = review;
  const same = members.filter((m) => m.id === member.id);
  const previous = same.find((m) => !m.emergency && m.item === member.item);
  const whole = same.find((m) => m.item === null && (m.emergency || member.item !== null));
  const individual = member.item === null && same.some((m) => m.item !== null);
  return (
    <div className="grid gap-1 text-sm">
      {!remove && previous ? (
        <>
          <p className="text-muted-foreground">
            {access.previous} · {rights(previous)}
          </p>
          <p className="font-semibold">
            {access.replacement} · {rights(member)}
          </p>
        </>
      ) : (
        <p>{rights(member)}</p>
      )}
      {whole && (
        <p className="font-semibold">
          {access.wholeRemains} · {rights(whole)}
        </p>
      )}
      {individual && <p className="font-semibold">{access.itemsRemain}</p>}
      {remove ? (
        <p>{access.copies}</p>
      ) : (
        <p>
          {access.setupKeys}
          {member.history && ' ' + access.historyKeys}
        </p>
      )}
    </div>
  );
}

export function Sharing({ view, connected }: { view: View; connected: boolean }) {
  const client = useClient();
  const groups = useMemo(() => group(view.heads.filter((e) => !e.value.organization)), [view.heads]);
  const org = useMemo(() => organization(view), [view]);
  const { options, ambiguous } = useMemo(() => shareOptions(groups, org), [groups, org]);
  const { directory } = view;
  const others = directory.members.filter((member) => member.id !== directory.owner);
  const [review, setReview] = useState<Review>();
  const [write, setWrite] = useState(false);
  const [history, setHistory] = useState(false);
  const [selection, setSelection] = useState('');
  const [verified, setVerified] = useState(false);
  const scope = useRef<HTMLSelectElement>(null);
  const manual = useRef<HTMLInputElement>(null);
  const [reused, setReused] = useState(false);
  const [recipientId, setRecipientId] = useState('');
  const recipientField = useFieldError();
  const [outcome, setOutcome] = useState<{ message: string; member: Member; epoch: number }>();
  const receipt = outcome?.epoch === directory.epoch ? outcome : undefined;
  if (receipt) {
    const updated = (member: Member) =>
      member.id === receipt.member.id && member.item === receipt.member.item && !member.emergency;
    others.sort((a, b) => Number(updated(b)) - Number(updated(a)));
  }
  const result = useRef<HTMLParagraphElement>(null);
  const { run, pending, error, clearError } = useTask();
  const item = selection === 'vault' ? null : selection;
  const missing = !!item && !options.has(item);
  const stale = !!review && !pending && (!connected || review.key !== reviewKey(view, review.member.item));
  const close = () => {
    setReview(undefined);
    setVerified(false);
    clearError();
  };

  function chooseRecipient(member?: Member) {
    recipientField.clear();
    clearError();
    setOutcome(undefined);
    setReused(!!member);
    setRecipientId(member?.id ?? '');
    // Reuse the ID only. Never carry an earlier scope or permissions to another share.
    setSelection('');
    setHistory(false);
    setWrite(false);
    requestAnimationFrame(() => {
      const target = member ? scope.current : manual.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
    });
  }

  function commit({ member, remove, key }: Review) {
    run(async () => {
      const state = client.snapshot();
      const latest = state.vaults.find((candidate) => candidate.directory.id === directory.id);
      if (
        !latest ||
        state.locked ||
        !state.signedIn ||
        state.profileId !== latest.directory.owner ||
        reviewKey(latest, member.item) !== key
      )
        throw Error(access.targetChanged);
      if (remove) await client.revoke(directory.id, member.id, member.item);
      else await client.grant(directory.id, member);
      const readback = client.snapshot().vaults.find((candidate) => candidate.directory.id === directory.id);
      const share = readback?.directory.members.find(
        (m) => !m.emergency && m.id === member.id && m.item === member.item,
      );
      const confirmed =
        readback && (remove ? !share : share && share.write === member.write && share.history === member.history);
      if (!remove) {
        setRecipientId('');
        setReused(false);
        setSelection('');
        setHistory(false);
        setWrite(false);
      }
      close();
      setOutcome({
        message: confirmed ? (remove ? access.removed : access.granted) : access.checkSync,
        member,
        epoch: readback?.directory.epoch ?? directory.epoch,
      });
      requestAnimationFrame(() => {
        result.current?.focus({ preventScroll: true });
        result.current?.scrollIntoView({ block: 'center' });
      });
    });
  }

  return (
    <>
      {connected ? (
        <FormSection
          title={access.sharing}
          description={others.some((member) => !member.emergency) ? access.help + ' ' + access.reuseHint : access.help}
        >
          <form
            className="grid gap-4"
            autoComplete="off"
            onChange={() => {
              clearError();
              setOutcome(undefined);
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if (pending || !selection || missing) return;
              const id = recipientId.trim().toLowerCase();
              if (!id || id === directory.owner)
                return recipientField.reject(event.currentTarget, 'id', id ? access.self : access.mismatch);
              const key = reviewKey(view, item);
              setOutcome(undefined);
              run(async () => {
                const recipient = await client.person(id);
                if (recipient.id !== id) throw Error(access.mismatch);
                setVerified(false);
                setReview({ member: { ...recipient, item, history, write }, key, remove: false });
              });
            }}
          >
            {reused ? (
              <div className="grid min-w-0 gap-2">
                <Value label={access.recipient} value={recipientId} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ui-touch-target justify-self-start"
                  disabled={pending}
                  onClick={() => chooseRecipient()}
                >
                  {access.another}
                </Button>
              </div>
            ) : (
              <Field
                ref={manual}
                label={access.recipient}
                name="id"
                value={recipientId}
                problem={recipientField.problem('id')}
                onChange={(event) => {
                  recipientField.clear();
                  setRecipientId(event.target.value);
                }}
                required
                disabled={pending}
              />
            )}
            <Label className="grid gap-2">
              {access.scope}
              <NativeSelect
                ref={scope}
                required
                className="w-full"
                value={selection}
                disabled={pending}
                onChange={(event) => setSelection(event.target.value)}
              >
                <option value="" disabled>
                  {access.select}
                </option>
                <option value="vault">{access.whole}</option>
                {missing && (
                  <option value={selection} disabled>
                    {items.missing}
                  </option>
                )}
                {[...options].map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            {selection && (
              <div role="status" className="-mt-2 text-sm">
                {missing ? (
                  <Failure message={access.missing} />
                ) : item === null ? (
                  access.wholeHelp
                ) : (
                  <Target org={org} groups={groups} ambiguous={ambiguous} item={item} />
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Label className="ui-touch-target">
                <Checkbox checked={write} disabled={pending} onCheckedChange={setWrite} />
                {access.allowWrite}
              </Label>
              <Label className="ui-touch-target">
                <Checkbox checked={history} disabled={pending} onCheckedChange={setHistory} />
                {access.includeHistory}
              </Label>
            </div>
            {!review && <Failure message={error} />}
            <Button type="submit" className="ui-control justify-self-start" disabled={pending || !selection || missing}>
              {access.review}
            </Button>
          </form>
        </FormSection>
      ) : (
        <p>{access.offline}</p>
      )}
      {(others.length > 0 || receipt) && (
        <FormSection title={access.members}>
          {receipt && (
            <p ref={result} tabIndex={-1} role="status" className="flex items-center gap-2 scroll-m-6 font-semibold">
              {receipt.message !== access.checkSync && <CircleCheck aria-hidden="true" className="size-4 shrink-0" />}
              {receipt.message}
            </p>
          )}
          {others.map((member) => (
            <div
              key={member.emergency ?? member.id + member.item}
              className="flex flex-col justify-between gap-2 border-b pb-4 last:border-b-0"
            >
              <div className="grid min-w-0 flex-1 gap-1">
                <Target org={org} groups={groups} ambiguous={ambiguous} item={member.item} />
                <p>{rights(member)}</p>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Recipient member={member} />
                {member.emergency ? (
                  <p>{emergency.settings}</p>
                ) : (
                  connected && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="ui-touch-target"
                        disabled={pending}
                        onClick={() => chooseRecipient(member)}
                      >
                        {access.reuse}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="ui-touch-target"
                        disabled={pending}
                        onClick={() => {
                          clearError();
                          setReview({ member, remove: true, key: reviewKey(view, member.item) });
                        }}
                      >
                        {text.revoke}
                      </Button>
                    </div>
                  )
                )}
              </div>
            </div>
          ))}
        </FormSection>
      )}
      {review && (
        <Prompt
          title={review.remove ? text.revoke : access.grant}
          description={<bdi className="block pb-2 sm:pb-0">{view.name}</bdi>}
          close={close}
        >
          <div className="grid min-w-0 gap-4">
            <div className="grid gap-2">
              <Target org={org} groups={groups} ambiguous={ambiguous} item={review.member.item} />
              <Consequences review={review} members={others} />
              <Value label={access.recipient} value={review.member.id} />
            </div>
            {!review.remove && !stale && (
              <>
                <p className="border-t pt-4 text-sm">{access.verify}</p>
                <Value label={text.key} value={review.member.publicKey} />
                <Value label={security.key} value={review.member.signingKey} />
                <Label className="ui-touch-target">
                  <Checkbox checked={verified} disabled={pending} onCheckedChange={setVerified} />
                  {access.verified}
                </Label>
              </>
            )}
            <Failure message={stale ? access.targetChanged : error} />
            <FormActions className="justify-end">
              {!review.remove && !stale && (
                <bdi className="hidden w-full text-sm font-semibold [@media(max-height:760px)]:block">
                  {review.member.item === null ? access.whole : options.get(review.member.item)}
                </bdi>
              )}
              <CancelPrompt />
              <Button
                variant={review.remove ? 'destructive' : 'default'}
                className="ui-control"
                disabled={pending || stale || (!review.remove && !verified)}
                onClick={() => commit(review)}
              >
                {review.remove ? text.revoke : access.grant}
              </Button>
            </FormActions>
          </div>
        </Prompt>
      )}
    </>
  );
}
