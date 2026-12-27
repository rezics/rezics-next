import {
  hasOpeningTime,
  isStandingPreferences,
  standingRegionKey,
  standingVersionKey,
  type StandingPreferences,
  type StandingRecord,
} from '@rezics/openings';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { SubjectField } from '../../subject/choice-field';
import { SubjectLink, useSubjectLabels } from '../../subject/public-labels';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { DatePreference, readDatePreference } from '../date-preference';
import {
  action,
  Amount,
  grid,
  help,
  OpeningLink,
  line,
  link,
  localZone,
  minor,
  Text,
  value,
  type Actions,
  type Address,
} from '../shared';

type Props = Actions & { subjectId?: string | undefined; saved?: StandingRecord | undefined; known: StandingRecord[] };

function existing(rows: StandingRecord[], next: StandingPreferences) {
  return rows.find(
    ({ preferences: p }) =>
      p &&
      p.subjectId === next.subjectId &&
      standingRegionKey(p.region) === standingRegionKey(next.region) &&
      standingVersionKey(p.experienceVersion) === standingVersionKey(next.experienceVersion),
  );
}

export function StandingEditor({ subjectId, saved, known, send, locked }: Props) {
  const initial = saved?.preferences;
  const chosen = initial?.subjectId ?? subjectId;
  const labels = useSubjectLabels(chosen ? [chosen] : []);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState<string>();
  const [currency, setCurrency] = useState(initial?.currency ?? 'CNY');
  const [exponent, setExponent] = useState(initial?.exponent ?? 2);
  const zone = initial?.timezone ?? localZone();
  const departure = useAuthoringDeparture(dirty, false, 'opening-standing');
  const cancel: Address = saved
    ? { view: 'standing', standingId: saved.standingId }
    : subjectId
      ? { subjectId }
      : { view: 'standing' };

  function changed() {
    setDirty(true);
    setDuplicate(undefined);
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const data = new FormData(event.currentTarget);
    const read = (key: string) => value(data, key);
    const timezone = read('timezone');
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone });
    } catch {
      setError(m.opening_zone());
      return;
    }
    const dates = readDatePreference(data, timezone);
    if (!dates) return setError(m.opening_bad_time());
    const preferences: StandingPreferences = {
      subjectId: chosen ?? read('subject'),
      region: read('region'),
      experienceVersion: read('version'),
      currency,
      exponent,
      timezone,
      seats: Number(read('seats')),
      noticeHours: Number(read('notice')),
      ceiling: minor(data, 'ceiling', exponent),
      ...(read('bid') ? { bid: minor(data, 'bid', exponent) } : {}),
      ...dates,
    };
    if (preferences.bid !== undefined && preferences.bid > preferences.ceiling) return setError(m.opening_bid_cap());
    if (!isStandingPreferences(preferences)) return setError(m.opening_invalid());
    if (!hasOpeningTime(preferences, Date.now())) return setError(m.opening_standing_elapsed());
    const prior = existing(known, preferences);
    if (prior && saved?.standingId !== prior.standingId) {
      setDuplicate(prior.standingId);
      return;
    }
    send(
      {
        kind: 'saveStanding',
        preferences,
        ...(saved ? { standingId: saved.standingId, revision: saved.revision } : {}),
      },
      departure.release,
    );
  }

  return (
    <form className="grid max-w-3xl gap-4" onSubmit={submit} onChange={changed}>
      <PageHeading>{saved ? m.opening_edit() : m.opening_save_standing()}</PageHeading>
      <p className={help}>{m.opening_standing_about()}</p>
      <fieldset className="grid min-w-0 gap-4" disabled={locked}>
        {chosen ? (
          <div className={line}>
            <SubjectLink id={chosen} labels={labels} />
          </div>
        ) : (
          <SubjectField name="subject" label={m.home_card_kind_subject()} disabled={locked} onSelect={changed} />
        )}
        <div className={grid}>
          <Text
            label={m.opening_standing_format()}
            name="version"
            maxLength={100}
            defaultValue={initial?.experienceVersion}
          />
          <Text label={m.opening_region()} name="region" maxLength={100} defaultValue={initial?.region} />
        </div>
        <p className={help}>{m.opening_standing_rule()}</p>
        <div className={grid}>
          <Text
            name="currency"
            label={m.creator_sale_currency()}
            pattern="[A-Z]{3}"
            maxLength={3}
            value={currency}
            onChange={(event) => {
              const code = event.target.value.toUpperCase();
              setCurrency(code);
              if (/^[A-Z]{3}$/.test(code)) {
                const digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
                  .maximumFractionDigits;
                setExponent(Math.min(digits ?? 2, 3));
              }
            }}
          />
          <ChoiceField
            label={m.opening_decimals()}
            value={String(exponent)}
            disabled={locked}
            items={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
            onValueChange={(value) => {
              changed();
              setExponent(Number(value));
            }}
          />
          <Amount name="ceiling" label={m.opening_ceiling()} unit={{ currency, exponent }} initial={initial?.ceiling} />
          <Amount
            name="bid"
            label={m.opening_bid()}
            unit={{ currency, exponent }}
            initial={initial?.bid}
            required={false}
          />
        </div>
        <p className={help}>{m.opening_bid_hint()}</p>
        <div className={grid + ' border-t pt-4'}>
          <Text
            name="seats"
            label={m.library_team_seats()}
            type="number"
            min={1}
            max={8}
            defaultValue={initial?.seats ?? 1}
          />
          <Text
            name="notice"
            label={m.opening_notice()}
            type="number"
            min={0}
            max={87600}
            defaultValue={initial?.noticeHours ?? 0}
          />
          <div className="@xl:col-span-2">
            <Text name="timezone" label={m.opening_zone()} maxLength={80} defaultValue={zone} />
          </div>
        </div>
        <DatePreference initial={initial} zone={zone} editableZone disabled={locked} changed={changed} />
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {duplicate && (
          <div role="alert" className={line}>
            {m.opening_standing_duplicate()}
            <OpeningLink className={link} search={{ edit: 'standing', standingId: duplicate }}>
              {m.opening_edit()}
            </OpeningLink>
          </div>
        )}
        <div className={line}>
          <Button type="submit" className={action}>
            {saved ? m.book_count_save() : m.opening_save_standing()}
          </Button>
          <OpeningLink className={link} search={cancel}>
            {m.action_cancel()}
          </OpeningLink>
        </div>
      </fieldset>
    </form>
  );
}
