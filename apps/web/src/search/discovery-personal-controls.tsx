import { useId, useState, useSyncExternalStore } from 'react';
import { RecordAudienceField, useRecordDefault, type RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import type { SubjectLibraryMutation, SubjectLibraryMutationResponse } from '../library/subject-slot-contract';
import { RatingControlView } from '../features/pages/rating-control';
import type { RatingQuestion } from '../features/pages/subject-ratings';
import type { DiscoveryCommandResult } from './discovery-personal-state';
import {
  changeDiscoveryVote,
  type DiscoveryVoteCapability,
  type DiscoveryVoteInput,
  changeDiscoveryEntry,
  type DiscoveryEntryCapability,
} from './discovery-personal-actions';
import type { DiscoveryPersonalPage, DiscoveryPersonalTarget } from './discovery-personal-state';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

const subscribeBrowser = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;
const serverRevision = () => 0;

/**
 * Controlled entry UI: no Subject read, session read, native writer or automatic retry lives in this component.
 * A host supplies released profile/exposure evidence and an existing current-reader native command adapter.
 */
export function DiscoveryPersonalControls({
  page,
  target,
  capability,
  locale,
  title,
  returnTo,
  write,
  suppressed = false,
}: {
  suppressed?: boolean;
  page: DiscoveryPersonalPage;
  target: DiscoveryPersonalTarget;
  capability: DiscoveryEntryCapability;
  locale: string;
  title: string;
  returnTo: string;
  write: (command: SubjectLibraryMutation) => Promise<SubjectLibraryMutationResponse>;
}) {
  useSyncExternalStore(page.subscribe, page.snapshot, serverRevision);
  const hydrated = useSyncExternalStore(subscribeBrowser, browserSnapshot, serverSnapshot);
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const id = useId();
  const preference = useRecordDefault('state');
  const existing = target.entry.state === 'present' ? target.entry : null;
  const choices = capability.state === 'ready' ? capability.states : [];
  const initial = choices.find((choice) => choice.id === existing?.entryState)?.id ?? '';
  const owner = JSON.stringify([target.rowKey, target.subjectId, target.entry, locale, choices]);
  const [draft, setDraft] = useState<{
    page: DiscoveryPersonalPage;
    owner: string;
    state: string;
    audience: RecordAudience;
  } | null>(null);
  if (draft && (draft.page !== page || draft.owner !== owner)) setDraft(null);
  const selected = draft?.state ?? initial;
  const audience = draft?.audience ?? existing?.audience ?? preference;
  const changed = !!selected && (existing?.entryState !== selected || existing?.audience !== audience);
  const accepts = locale === page.locale && page.accepts(target);
  const state = accepts ? page.state(target.rowKey, 'entry') : 'retired';
  const current = page.current() && accepts;
  const active = hydrated && !suppressed && current && state !== 'pending';

  const notice = (() => {
    switch (state) {
      case 'pending':
        return m.discovery_personal_pending({}, options);
      case 'rejected':
        return m.discovery_personal_rejected({}, options);
      case 'uncertain':
        return m.discovery_personal_uncertain({}, options);
      case 'successful':
        return m.discovery_personal_successful({}, options);
      case 'retired':
        return m.discovery_personal_retired({}, options);
      default:
        return !current ? m.discovery_personal_retired({}, options) : null;
    }
  })();
  if (capability.state === 'signed-out')
    return (
      <a
        className={buttonVariants({ variant: 'outline' })}
        href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`}
      >
        {m.account_sign_in({}, options)}
      </a>
    );
  if (capability.state !== 'ready' || target.entry.state === 'unavailable') return null;
  const save = () => {
    if (!active || !changed || !capability.save || !choices.some((choice) => choice.id === selected)) return;
    void changeDiscoveryEntry({
      page,
      rowKey: target.rowKey,
      capability,
      action: { state: selected, audience },
      write,
    });
  };
  return (
    <form
      data-slot="discovery-personal-controls"
      aria-busy={state === 'pending'}
      aria-labelledby={`${id}-label`}
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {capability.save && choices.length > 0 ? (
        <>
          <label id={`${id}-label`} htmlFor={id} className="block text-sm font-medium">
            {m.discovery_personal_state({ title }, options)}
          </label>
          <div className="flex flex-wrap gap-2">
            <Select
              disabled={!hydrated}
              items={choices.map((choice) => ({ value: choice.id, label: choice.label.text }))}
              value={suppressed || !selected ? null : selected}
              onValueChange={(next, details) => {
                if (active && next && details.reason === 'item-press') setDraft({ page, owner, state: next, audience });
              }}
            >
              <SelectTrigger
                id={id}
                data-discovery-entry-state=""
                className="min-w-0 w-auto flex-[1_1_8rem]"
                aria-disabled={!active}
                onKeyDown={(event) => {
                  if (!active && event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault();
                }}
              >
                <SelectValue
                  placeholder={
                    suppressed
                      ? undefined
                      : existing
                        ? m.library_other({}, options)
                        : m.library_subject_add({}, options)
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {suppressed ? <SelectItem value={null} /> : null}
                  {choices.map((choice) => (
                    <SelectItem key={choice.id} value={choice.id} lang={choice.label.lang}>
                      {choice.label.text}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {!suppressed && (
              <RecordAudienceField
                label={m.library_subject_entry_visibility({}, options)}
                value={audience}
                disabled={!active}
                onChange={(next) => {
                  if (active) setDraft({ page, owner, state: selected, audience: next });
                }}
              />
            )}
            <Button type="submit" variant="outline" disabled={!hydrated} aria-disabled={!active || !changed}>
              {audience === 'public' && !suppressed
                ? m.library_subject_entry_save_public({}, options)
                : m.library_subject_save({}, options)}
            </Button>
          </div>
        </>
      ) : (
        <span id={`${id}-label`} className="sr-only">
          {m.discovery_personal_state({ title }, options)}
        </span>
      )}
      {capability.remove && target.entry.state === 'present' ? (
        <Button
          type="button"
          variant="outline"
          disabled={!hydrated}
          aria-disabled={!active}
          onClick={() => {
            if (active && target.entry.state === 'present')
              void changeDiscoveryEntry({ page, rowKey: target.rowKey, capability, action: { remove: true }, write });
          }}
        >
          {m.library_remove({}, options)}
        </Button>
      ) : null}
      {notice ? (
        <p id={`${id}-status`} role="status" className="text-sm" aria-live="polite">
          {notice}
        </p>
      ) : null}
    </form>
  );
}

/** The native score view is controlled by the same lifetime, with its Subject-only fallback disabled. */
export function DiscoveryScoreControls({
  page,
  target,
  capability,
  locale,
  returnTo,
  write,
  suppressed = false,
}: {
  page: DiscoveryPersonalPage;
  target: DiscoveryPersonalTarget;
  capability: DiscoveryVoteCapability;
  locale: string;
  returnTo: string;
  suppressed?: boolean;
  write: (command: DiscoveryVoteInput) => Promise<DiscoveryCommandResult>;
}) {
  useSyncExternalStore(page.subscribe, page.snapshot, serverRevision);
  const hydrated = useSyncExternalStore(subscribeBrowser, browserSnapshot, serverSnapshot);
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const state = page.accepts(target) && locale === page.locale ? page.state(target.rowKey, 'vote') : 'retired';
  const current = hydrated && !suppressed && page.current() && page.accepts(target) && locale === page.locale;
  const notice =
    state === 'pending'
      ? m.discovery_personal_pending({}, options)
      : state === 'successful'
        ? m.discovery_personal_successful({}, options)
        : state === 'rejected'
          ? m.discovery_personal_rejected({}, options)
          : state === 'uncertain'
            ? m.discovery_personal_uncertain({}, options)
            : state === 'retired'
              ? m.discovery_personal_retired({}, options)
              : null;
  const q = target.question;
  if (capability.state !== 'ready' || !q || target.vote.state === 'unavailable') return null;
  const change = (units: number | null, audience?: 'public' | 'private') => {
    if (!current || state === 'pending') return;
    void changeDiscoveryVote({
      page,
      rowKey: target.rowKey,
      capability,
      units,
      ...(audience ? { audience } : {}),
      write,
    });
  };
  return (
    <RatingControlView
      question={{ ...q, grain: q.grain as RatingQuestion['grain'], label: m.subject_rating_control_label({}, options) }}
      subjectId={target.subjectId}
      locale={locale}
      returnTo={returnTo}
      nativeFallback={false}
      hideValue={suppressed}
      state={
        target.vote.state === 'present'
          ? { kind: 'ready', units: target.vote.units, audience: target.vote.audience }
          : { kind: 'ready', units: null }
      }
      pending={!current || state === 'pending'}
      failure={notice}
      onSet={change}
      onClear={() => change(null)}
    />
  );
}
