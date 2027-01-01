import { useCallback, useId, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { findJoinedRealm } from '../../community/joined-realm-actions';
import { JoinedRealmLookup } from '../../community/joined-realm-lookup';
import { m } from '../../paraglide/messages.js';
import { preparedReviewReader } from '../../subject/review-reader';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { readReviewRatingChoices } from '../../threads/review-vote-read';

type Source = { id: string; label: string };

/** A choice belongs to the current reader visit, independently of the visible membership window. */
export function useRatingSources(viewer: string, enabled: boolean, initialRealm?: string) {
  const [chosen, choose] = useState<Source | undefined>(() =>
    initialRealm ? { id: initialRealm, label: m.review_rating_board_realm() } : undefined,
  );
  const directory = useReviewPage(
    enabled,
    useCallback(
      (cursor, signal) =>
        readReviewRatingChoices({
          data: { source: 'realms', expectedReader: viewer, ...(cursor ? { cursor } : {}) },
          signal,
        }),
      [viewer],
    ),
  );
  const rows = [...(directory.page?.rows ?? [])];
  if (chosen && !rows.some((row) => row.id === chosen.id)) rows.unshift(chosen);
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.label],
  );
  const items = rows.map(({ id, label }) => ({
    value: id,
    label: peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label,
  }));
  const realm = chosen?.id ?? '';
  const realmLabel = items.find((row) => row.value === realm)?.label;
  return { viewer, directory, items, rows, realm, realmLabel, choose };
}

export function RatingSourceField({
  source,
  credential,
  disabled,
  global,
  locale,
  current,
}: {
  source: ReturnType<typeof useRatingSources>;
  credential: string;
  disabled?: boolean | undefined;
  global?: boolean;
  locale: string;
  current?: () => boolean;
}) {
  const { viewer, directory, items, rows, realm, choose } = source;
  const options = { locale: locale as never };
  const label = m.review_rating_source({}, options);
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const canChoose = () => !disabled && (!current || current());
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const paged = !!(directory.next || directory.first || directory.failed);
  return (
    <div className="min-w-0 space-y-2">
      {global || items.length ? (
        <ChoiceField
          wrap
          label={label}
          value={realm}
          disabled={disabled}
          onValueChange={(value) => {
            if (!canChoose()) return;
            setOpen(false);
            choose(rows.find((row) => row.id === value));
          }}
          items={[
            { value: '', label: global ? m.review_rating_global({}, options) : m.checkin_realm_choose({}, options) },
            ...items,
          ]}
        />
      ) : !directory.pending && !directory.failed ? (
        <p role="status" className="text-sm">
          {directory.next ? m.work_rating_directory_next({}, options) : m.release_rating_no_realms({}, options)}
        </p>
      ) : null}
      {!disabled && (paged || directory.pending) && (
        <div className="min-w-0 space-y-2">
          <ReviewPageControls {...directory} label={label} />
          {paged && credential && (
            <Button
              ref={trigger}
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm h-auto w-full justify-start whitespace-normal"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              onClick={() => setOpen(!open)}
            >
              <Search aria-hidden />
              {m.rating_source_find_joined({}, options)}
              <ChevronDown aria-hidden className={open ? 'ms-auto rotate-180' : 'ms-auto'} />
            </Button>
          )}
        </div>
      )}
      {open && paged && !disabled && credential && (
        <div
          id={id}
          className="min-w-0 space-y-2"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        >
          <JoinedRealmLookup
            currentRealmId={realm}
            read={async (query, signal) => {
              const expected = await preparedReviewReader(viewer, credential);
              if (!expected || signal.aborted || !canChoose()) return { kind: 'unavailable' };
              return findJoinedRealm(expected, query, signal);
            }}
            onChoose={({ realmId, title, address }) => {
              if (!canChoose()) return;
              choose({ id: realmId, label: address ? title + ' · r/' + address : title });
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}
