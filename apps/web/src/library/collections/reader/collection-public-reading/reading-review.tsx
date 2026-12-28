import { ChallengeOffer } from './reading-challenges';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Download } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { ReadingChoices, type Selection } from './reading-choices';
import { downloadReadings, ReadingReminder } from './reading-download';
import { saveCalendar } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { checkPlan, planLimit, type Review, type SavedPlan } from './reading-plan';

export function ReadingReview({
  collectionId,
  pageHref,
  choices,
  onChange,
  owner,
  compare,
  previous,
  onSaved,
  back,
}: Selection & {
  collectionId: string;
  owner: string | null;
  compare: SavedPlan | undefined;
  previous: SavedPlan | undefined;
  onSaved: (plan: SavedPlan) => void;
  back: () => void;
}) {
  const [request, setRequest] = useState({ choices, previous: compare });
  const [result, setResult] = useState<Review>();
  const [busy, setBusy] = useState(true);
  const [remind, setRemind] = useState(false);
  const [remember, setRemember] = useState(false);
  const [message, setMessage] = useState('');
  const receipt = useRef<HTMLParagraphElement>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (message) {
      receipt.current?.focus({ preventScroll: true });
      receipt.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [message]);
  const download = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => download.current?.abort(), []);
  const start = useRef<HTMLButtonElement>(null);
  function focusStart() {
    start.current?.focus();
    start.current?.scrollIntoView({ block: 'nearest' });
  }
  useEffect(() => {
    focusStart();
    const controller = new AbortController();
    checkPlan(collectionId, request.choices, request.previous, controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return;
        setResult(value);
        setBusy(false);
      },
      () => {
        if (!controller.signal.aborted) setBusy(false);
      },
    );
    return () => {
      controller.abort();
      download.current?.abort();
    };
  }, [collectionId, request]);

  const selected = (result ? [...result.plan.entries, ...result.additions] : [])
    .filter((row) => choices.some((choice) => choice.id === row.id))
    .sort((a, b) => a.day.localeCompare(b.day));

  async function save() {
    if (busy || !selected.length || selected.length !== choices.length) return;
    const controller = new AbortController();
    download.current = controller;
    setBusy(true);
    setMessage('');
    setChanged(false);
    try {
      const fresh = await checkPlan(collectionId, selected, undefined, controller.signal);
      if (controller.signal.aborted) return;
      const entries = fresh.plan.entries;
      if (
        fresh.missing.length ||
        selected.some(
          ({ id, day, title, chapter }) =>
            !entries.some((row) => row.id === id && row.day === day && row.title === title && row.chapter === chapter),
        )
      ) {
        setResult(fresh);
        setChanged(true);
        focusStart();
        return;
      }
      try {
        downloadReadings(
          entries.map((row) => {
            const href = collectionSharedMemberAddress(pageHref, row.id);
            if (!href) throw new Error('Missing reading address');
            return { ...row, href, collectionId, memberId: row.id };
          }),
          remind,
        );
      } catch {
        setMessage(m.library_export_save_failed());
        return;
      }
      if (remember) {
        if (!(await saveCalendar(owner, collectionId, previous, fresh.plan, controller.signal))) {
          setMessage(
            owner ? m.collection_plan_downloaded() + ' ' + shelfLabels().failed : m.collection_plan_storage_error(),
          );
          return;
        }
        onSaved(fresh.plan);
        onChange(fresh.plan.entries);
        setResult(fresh);
        setRemember(false);
        setMessage(
          owner ? m.collection_plan_downloaded() + ' ' + m.collection_reading_saved() : m.collection_plan_saved(),
        );
      } else setMessage(m.collection_plan_downloaded());
    } catch {
      if (!controller.signal.aborted) setMessage(m.collection_lists_agenda_error());
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const controls = {
    choices,
    pageHref,
    disabled: busy,
    window: result?.window ?? [],
    onChange: (next: Selection['choices']) => {
      setMessage('');
      onChange(next);
    },
  };
  return (
    <div className="space-y-3">
      <Button ref={start} className="ui-control" type="button" variant="outline" onClick={back}>
        {m.collection_plan_back()}
      </Button>
      {changed && <p role="status">{m.collection_plan_changed()}</p>}
      {!result && !busy && (
        <div>
          <p role="alert">{m.collection_lists_agenda_error()}</p>
          <Button
            className="ui-control"
            type="button"
            onClick={() => {
              setBusy(true);
              setRequest({ choices, previous: compare });
            }}
          >
            {m.library_collections_retry()}
          </Button>
        </div>
      )}
      {result && (
        <>
          <ReadingChoices
            {...controls}
            rows={result.plan.entries}
            missing={result.missing.filter((row) => choices.some((choice) => row.id === choice.id))}
          />
          {result.additions.length > 0 && (
            <>
              <h3 className="font-semibold">{m.collection_plan_new()}</h3>
              <ReadingChoices {...controls} rows={result.additions} />
            </>
          )}
          {result.partial && <p>{m.collection_plan_partial()}</p>}
          {choices.length >= planLimit && <p>{m.collection_plan_limit()}</p>}
          {selected.length > 0 && selected.length === choices.length && !busy && (
            <ChallengeOffer
              selection={{ collectionId, members: selected.map(({ id }) => id), minimum: selected.length }}
            />
          )}
          <p className="text-muted-foreground">{m.collection_plan_file()}</p>
          <ReadingReminder remind={remind} change={setRemind} disabled={busy} />
          <label className="ui-control flex cursor-pointer items-center gap-3">
            <Checkbox disabled={busy} checked={remember} onCheckedChange={setRemember} />
            {owner
              ? previous
                ? shelfLabels().replace
                : shelfLabels().plan
              : previous
                ? m.collection_plan_replace()
                : m.collection_plan_remember()}
          </label>
          <Button
            type="button"
            className="ui-control h-auto max-w-full whitespace-normal"
            disabled={busy || !selected.length || selected.length !== choices.length}
            onClick={save}
          >
            <Download aria-hidden />
            {m.collection_plan_download({ count: selected.length })}
          </Button>
        </>
      )}
      {busy && <p role="status">{m.collection_lists_agenda_loading()}</p>}
      {message && (
        <p ref={receipt} role="status" tabIndex={-1} className="outline-none">
          {message}
        </p>
      )}
    </div>
  );
}
