import type { Companion } from '@rezics/account-sync/companion';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useContext, useLayoutEffect, useRef, useState, createContext } from 'react';
import { Check } from '../controls';
import {
  checkAccountSource,
  encodeClip,
  prepareAccountClip,
  writeAccountClip,
  type AccountClip,
  type AccountCopy,
} from './account-clip';
import { excerpt, location, readingParts, savedText, type Highlight } from './highlights';
import { currentMark, type PickedHighlight } from './reading-note';
import { useCapture } from './services';
import type { SavedClip } from './saved';

type Destination = {
  owner: string;
  account: Companion;
  openAccount: (next: { copy: AccountCopy }) => void;
};
export const AccountDestination = createContext<Destination | null>(null);

type Review =
  | { item: SavedClip }
  | {
      groups: Map<string, PickedHighlight[]>;
      records: Map<string, SavedClip>;
      notes: Set<string>;
    };

// A reading note is a new text, in review order. Never reuse the export
// markdown, which can include a source, addresses and other metadata.
function readingNote(review: Exclude<Review, { item: SavedClip }>, title: string, captured: string): AccountClip {
  const highlights: Highlight[] = [];
  let text = '';
  let index = 0;
  for (const [id, picks] of review.groups) {
    const clip = review.records.get(id);
    if (!clip) throw Error('Reopen this selection to review its sources.');
    checkAccountSource(clip);
    const parts = readingParts(savedText(clip));
    text += (text ? '\n\n' : '') + 'Source ' + ++index;
    for (const pick of picks) {
      const mark = currentMark(pick, clip);
      if (!mark) throw Error('Reopen this selection to review its sources.');
      text += '\n\n' + location(parts, mark.start).label + '\n';
      const start = text.length;
      text += pick.exact;
      highlights.push({ start, end: text.length, note: review.notes.has(pick.key) ? mark.note : '' });
    }
  }
  const parts = readingParts(text);
  for (const mark of highlights) {
    const { offset, part } = location(parts, mark.start);
    if (mark.end > offset + parts[part]!.length)
      throw Error(
        'A highlight spans two parts in this order. Move it, shorten the selection or copy its saved article instead.',
      );
  }
  const value: AccountClip = {
    format: 'connect-clip/1',
    mode: 'article',
    title,
    captured,
    text,
    note: '',
    tags: '',
    highlights,
  };
  encodeClip(value);
  return value;
}

export function AccountTransfer(props: Review) {
  const destination = useContext(AccountDestination);
  if (!destination || !destination.account.enabled) return null;
  return <Offer key={destination.owner} destination={destination} review={props} />;
}

function Offer({ review, destination }: { review: Review; destination: Destination }) {
  const [open, show] = useState(false);
  const [notes, include] = useState(false);
  const [title, name] = useState('Reading note');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [captured] = useState(() => new Date().toISOString());
  const { readSelection } = useCapture();
  const latest = useRef<Review | undefined>(review);
  useLayoutEffect(() => {
    latest.current = review;
    return () => {
      latest.current = undefined;
    };
  }, [review]);
  if (!open)
    return (
      <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => show(true)}>
        Review account copy
      </Button>
    );
  const prepare = (input: Review) =>
    'item' in input ? prepareAccountClip(input.item, notes) : readingNote(input, title, captured);
  let prepared: AccountClip | undefined;
  let warning = '';
  try {
    prepared = prepare(review);
  } catch (problem) {
    warning = problem instanceof Error ? problem.message : 'Keep this copy on the device.';
  }
  const clip = prepared;
  async function confirm(expected: AccountClip) {
    wait(true);
    fail('');
    try {
      const records = await readSelection('item' in review ? [review.item.id] : [...review.groups.keys()]);
      const current = latest.current;
      if (!current) return;
      const fresh = 'item' in review ? records.get(review.item.id) : undefined;
      const raw = encodeClip(expected);
      if (
        ('item' in review && fresh?.revision !== review.item.revision) ||
        encodeClip(prepare(current)) !== raw ||
        encodeClip(prepare('item' in review ? { item: fresh! } : { ...review, records })) !== raw
      )
        throw Error('The selection changed. Reopen it and review the latest copy.');
      const copy = await writeAccountClip(destination.account, expected);
      if (latest.current) destination.openAccount({ copy });
    } catch (problem) {
      fail(problem instanceof Error ? problem.message : 'Could not save the account copy.');
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy} className="notice stack">
      <div className="row justify-between">
        <h2>Copy to my account</h2>
        <Button
          className="ui-control-sm"
          size="sm"
          variant="ghost"
          autoFocus
          onClick={() => {
            include(false);
            show(false);
            fail('');
          }}
        >
          Cancel
        </Button>
      </div>
      <p>This saves a separate copy. The original stays on this device. Check for private details first.</p>
      {'item' in review ? (
        <>
          <small>
            Includes the title, text, capture time, highlights and reading place. Source addresses, surrounding text,
            Subjects and drafts stay out.
          </small>
          {(review.item.note || review.item.tags || review.item.highlights?.some((mark) => mark.note)) && (
            <Check
              checked={notes}
              set={(value) => {
                include(value);
                fail('');
              }}
            >
              Include annotation, tags and highlight notes
            </Check>
          )}
        </>
      ) : (
        <>
          <p>
            Keep these highlights in this order with only the notes you checked. The new reading omits source names and
            links.
          </p>
          <label className="field">
            Title
            <Input
              value={title}
              maxLength={512}
              onChange={(e) => {
                name(e.target.value);
                fail('');
              }}
            />
          </label>
        </>
      )}
      {clip && (
        <>
          {'item' in review && <strong dir="auto">{clip.title}</strong>}
          <pre className="raw box" tabIndex={0} dir="auto">
            {clip.text}
          </pre>
          {clip.note && <p dir="auto">{clip.note}</p>}
          {clip.tags && <p dir="auto">Tags · {clip.tags}</p>}
          {!!clip.highlights.length && (
            <NativeDisclosure
              label={'Highlights · ' + clip.highlights.length}
              open={'item' in review ? undefined : true}
            >
              {clip.highlights.map((mark) => (
                <div key={mark.start} className="listing">
                  <p dir="auto">
                    <mark>{excerpt(clip.text, mark)}</mark> {mark.note}
                  </p>
                </div>
              ))}
            </NativeDisclosure>
          )}
          <Button className="ui-control-sm" size="sm" onClick={() => void confirm(clip)}>
            Save account copy
          </Button>
        </>
      )}
      {(warning || error) && <p role="alert">{warning || error}</p>}
    </fieldset>
  );
}
