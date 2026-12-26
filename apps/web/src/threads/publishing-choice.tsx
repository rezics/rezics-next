import type { PublishingAs } from '@rezics/client';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useId, useRef, useState } from 'react';
import { requestPublishing } from '../accounts/publishing/browser';
import { forPublication, referenceText, type Invitation } from '../accounts/publishing/contract';
import { observeInvitations, publisherName, type SavedInvitation } from '../accounts/publishing/saved';
import { m } from '../paraglide/messages.js';
import type { BrowserSession } from '../reader/lifetime';

type Choice = { selected: SavedInvitation; invitation?: Invitation; pending: boolean };
type Props = {
  session: BrowserSession | undefined;
  placeId: string | undefined;
  threadId: string | undefined;
  parentId: string | null | undefined;
  current: () => boolean;
  supported: boolean;
  restricted: boolean;
  locked: boolean;
  invalidate: () => void;
};

/** Each composition starts personal. Checking, losing or refusing a selected invitation blocks submission
 * until the writer explicitly changes back. A changed target cannot borrow the previous selection. */
export function usePublishingChoice({
  session,
  placeId,
  threadId,
  parentId,
  current,
  supported,
  restricted,
  locked,
  invalidate,
}: Props) {
  const id = useId();
  const viewer = session?.state === 'signed-in' && session.csrfToken ? session.subject : null;
  const [saved, setSaved] = useState<SavedInvitation[]>([]);
  const [choice, setChoice] = useState<(Choice & { scope: string }) | null>(null);
  const active = useRef<AbortController | null>(null);
  const scope = JSON.stringify([viewer, placeId, threadId, parentId ?? null]);
  const live = useRef(scope);
  live.current = scope;
  useEffect(() => {
    if (supported && viewer) return observeInvitations(viewer, setSaved);
  }, [viewer, supported]);
  useEffect(() => () => active.current?.abort(), []);

  function clear() {
    active.current?.abort();
    active.current = null;
    setChoice(null);
  }

  async function choose(value: string | null) {
    if (!viewer || !session?.csrfToken || !current() || locked || !value) return;
    const selected = saved.find((item) => referenceText(item) === value);
    if (!selected && value !== 'self') return;
    clear();
    invalidate();
    if (!selected) return;
    const { accountId, grantId } = selected;
    setChoice({ selected, scope, pending: true });
    const controller = new AbortController();
    active.current = controller;
    const result = await requestPublishing(
      viewer,
      session.csrfToken,
      {
        op: 'open',
        reference: { accountId, grantId },
      },
      controller.signal,
    );
    if (controller.signal.aborted || !current()) return;
    active.current = null;
    const invitation = result.state === 'invitation' ? result.invitation : undefined;
    if (
      invitation &&
      placeId &&
      live.current === scope &&
      referenceText(invitation.grant) === value &&
      forPublication(invitation.grant, placeId, threadId)
    ) {
      setChoice({ selected, scope, pending: false, invitation });
    } else setChoice({ selected, scope, pending: false });
  }

  const selected = choice?.selected;
  const value = selected ? referenceText(selected) : 'self';
  const isSaved = saved.some((item) => referenceText(item) === value);
  const invitation = choice?.invitation;
  const eligible = Boolean(supported && isSaved && choice?.scope === scope && invitation);
  const author: { publishingAs?: PublishingAs } = selected
    ? { publishingAs: { accountId: selected.accountId, grantId: selected.grantId } }
    : {};
  const blocked = !!choice && (!eligible || restricted);
  const candidates = selected && !isSaved ? [selected, ...saved] : saved;
  const items = [
    { value: 'self', label: m.publishing_myself() },
    ...candidates.map((item) => {
      const name = invitation && referenceText(item) === value ? publisherName(invitation.author) : item.name;
      const duplicate = candidates.some((other) => other !== item && other.name === item.name);
      return { value: referenceText(item), label: duplicate ? name + ' · …' + item.grantId.slice(-8) : name };
    }),
  ];
  const control =
    viewer && (choice || (supported && saved.length)) ? (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm wrap-anywhere">
        <label htmlFor={id} className="font-medium">
          {m.publishing_as()}
        </label>
        <Select<string, false>
          items={items}
          value={value}
          disabled={locked}
          onValueChange={(next) => void choose(next)}
        >
          <SelectTrigger
            id={id}
            className="ui-control min-w-0 max-w-full flex-1 sm:flex-none data-[size=default]:h-auto"
          >
            <SelectValue className="min-w-0 whitespace-normal wrap-anywhere" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  <span className="whitespace-normal wrap-anywhere">{item.label}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {choice && (
          <p role="status" className="min-w-0 basis-full text-sm text-muted-foreground">
            {choice.pending
              ? m.access_loading()
              : !eligible
                ? m.publishing_unavailable()
                : restricted
                  ? m.publishing_limited()
                  : m.publishing_attribution()}
          </p>
        )}
      </div>
    ) : null;
  return { author, blocked, control, clear, name: invitation && publisherName(invitation.author) };
}
