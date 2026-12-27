import { choiceMemoryKey, InvalidStoryBlock, type Condition, type Outcome, type TrialAddress } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRight, CornerUpLeft } from 'lucide-react';
import { useRef, useState } from 'react';
import { DraftIssue, type DraftChapter } from './narrata-draft';
import { choiceCopy } from './narrata-choice-copy';
import { trialCopy } from './narrata-trial-copy';
import { rememberedOption } from './narrata-trial-view';
import { authorCopy } from './narrata-author-copy';
import { ruleLabel, ruleText } from './narrata-rule-text';
import type { InspectorProps } from './narrata-trial-inspector';
import type { TrialBook, TrialFrame } from './narrata-trial-session';

type Link = TrialAddress & { outcome: Outcome; label: string };
type Reference = {
  address: TrialAddress & { ruleGroup: 'visibleIf' | 'enabledIf' | 'when'; ruleRow: number };
  condition: Condition;
  multiple: boolean;
  label: string;
};

function referenceLabel(book: TrialBook, { address, condition, multiple }: Reference) {
  const { locale } = book.binding;
  const { key, op, value } = condition;
  const heading = ruleLabel(locale, address.ruleGroup) + (multiple ? ' (' + (address.ruleRow + 1) + ')' : '');
  if (!key.startsWith('picked:')) return heading + ' · ' + ruleText(condition);
  const option = rememberedOption(book, key, address.occurrenceId);
  if (op !== 'eq' || (value !== 0 && value !== 1)) return heading + ' · ' + ruleText(condition, option);
  const words = authorCopy[locale];
  return [heading, option, value ? words.chosen : words.skipped].join(' · ');
}

type ChapterRoutes = {
  id: string;
  links: Link[];
  writes: Set<string>;
  references: Reference[];
};

function routes({ row, chapter }: TrialFrame): ChapterRoutes {
  const { occurrenceId } = row;
  const links: Link[] = [];
  const references: Reference[] = [];
  const writes = new Set<string>();
  for (const { choicePointId, options } of chapter.choices) {
    for (const option of options) {
      const { id: optionId, label, outcome } = option;
      const source = { occurrenceId, choicePointId, optionId, label };
      links.push({ ...source, outcome });
      if (option.remember) writes.add(choiceMemoryKey(occurrenceId, optionId));
      for (const { key } of option.effects ?? []) writes.add(key);
      for (const ruleGroup of ['visibleIf', 'enabledIf'] as const) {
        option[ruleGroup]?.forEach((condition, ruleRow, group) => {
          references.push({
            address: { occurrenceId, choicePointId, optionId, ruleGroup, ruleRow, rulePart: 'key' },
            condition,
            multiple: group.length > 1,
            label,
          });
        });
      }
    }
  }
  for (const { variant } of chapter.variants) {
    for (const alternative of variant.alternatives) {
      alternative.when.forEach((condition, ruleRow) => {
        references.push({
          address: {
            occurrenceId,
            variantId: variant.variantId,
            alternativeId: alternative.id,
            ruleGroup: 'when',
            ruleRow,
            rulePart: 'key',
          },
          condition,
          multiple: alternative.when.length > 1,
          label: alternative.text.slice(0, 100),
        });
      });
    }
  }
  return { id: occurrenceId, links, writes, references };
}

function matches(row: DraftChapter, query: string) {
  return (
    !query ||
    row.occurrenceId === query ||
    String(row.number) === query ||
    (row.path + ' ' + row.title).toLocaleLowerCase().includes(query.toLocaleLowerCase())
  );
}

export function ChapterMap({ inspection, jump, run, setEntry }: InspectorProps) {
  const { first, book, frame } = inspection;
  const { locale } = book.binding;
  const copy = trialCopy(locale);
  const labels = choiceCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  const [focus, setFocus] = useState(frame.row.occurrenceId);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(10);
  const [index, setIndex] = useState(() => new Map([[focus, routes(frame)]]));
  const [issues, setIssues] = useState<{ address: TrialAddress; kind: 'invalid' | 'missing' }[]>([]);
  const [loaded, setLoaded] = useState(book.directory.size);
  const current = index.get(focus)!;
  const chapters = [...index.values()];
  const directory = [...book.directory.values()];
  const results = directory.filter((row) => matches(row, query.trim()));
  const seen = new Set([...index.keys(), ...issues.map(({ address }) => address.occurrenceId)]);
  const complete = !book.more && directory.every(({ occurrenceId }) => seen.has(occurrenceId));

  function search(all: boolean) {
    run(async (signal) => {
      while (book.more) {
        await book.next(signal);
        if (!all) break;
      }
      signal.throwIfAborted();
      setLoaded(book.directory.size);
    });
  }

  function select(id: string) {
    run(async (signal) => {
      const chapter = await book.frame(id, signal);
      setIndex((prior) => new Map(prior).set(id, routes(chapter)));
      setFocus(id);
      setQuery('');
      setLimit(10);
      requestAnimationFrame(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: 'nearest' });
      });
    });
  }

  function scan() {
    run(async (signal) => {
      const waiting = () => [...book.directory.values()].filter(({ occurrenceId }) => !seen.has(occurrenceId));
      while (book.more && !waiting().length) await book.next(signal);
      setLoaded(book.directory.size);
      for (const { occurrenceId } of waiting().slice(0, 20)) {
        try {
          const frame = await book.frame(occurrenceId, signal);
          const row = routes(frame);
          setIndex((prior) => new Map(prior).set(occurrenceId, row));
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof InvalidStoryBlock)
            setIssues((prior) => [...prior, { address: { occurrenceId, ...error.location }, kind: 'invalid' }]);
          else if (error instanceof DraftIssue && error.kind === 'missing')
            setIssues((prior) => [...prior, { address: { occurrenceId }, kind: 'missing' }]);
          else throw error;
        }
      }
    });
  }

  const incoming = chapters.flatMap(({ links }) =>
    links.filter(({ outcome }) => 'occurrenceId' in outcome && outcome.occurrenceId === focus),
  );
  const refs = chapters.flatMap(({ references }) =>
    references.filter(({ address, condition }) => address.occurrenceId === focus || current.writes.has(condition.key)),
  );
  const linked = new Set(
    chapters.flatMap(({ id, links }) =>
      links.flatMap(({ outcome }) =>
        'occurrenceId' in outcome && outcome.occurrenceId !== id ? [outcome.occurrenceId] : [],
      ),
    ),
  );
  const unattached =
    complete && !issues.length
      ? directory.filter(({ occurrenceId }) => occurrenceId !== first && !linked.has(occurrenceId))
      : [];
  const title = (id: string) => {
    const chapter = book.directory.get(id);
    if (chapter) return chapter.number + '. ' + book.title(id);
    return book.rows.get(id)?.title ?? (book.more ? labels.unknown : labels.missing);
  };
  return (
    <section className="grid min-w-0 gap-3 border-t pt-3">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold">
          {title(focus)}
        </h3>
        {first !== focus && (
          <Button type="button" size="sm" className="ui-control-sm" variant="outline" onClick={() => setEntry(focus)}>
            {copy.startHere}
          </Button>
        )}
      </div>
      <NativeDisclosure key={focus} label={copy.search + ' · ' + loaded + (book.more ? '+' : '')}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            search(true);
          }}
          className="grid min-w-0 gap-2"
        >
          <Input
            type="search"
            aria-label={labels.search}
            placeholder={labels.search}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(10);
            }}
          />
          {book.more && (
            <Button className="ui-control w-fit" type="submit" variant="outline">
              {copy.search}
            </Button>
          )}
          <ul className="max-h-56 overflow-y-auto">
            {results.slice(0, limit).map((row) => (
              <li key={row.occurrenceId}>
                <button
                  type="button"
                  aria-current={row.occurrenceId === focus}
                  onClick={() => select(row.occurrenceId)}
                  className="ui-touch-target flex w-full flex-wrap items-baseline gap-x-2 rounded-md px-2 py-1 text-start wrap-anywhere hover:bg-muted aria-current:font-semibold"
                >
                  {title(row.occurrenceId)}
                  {row.path && <span className="text-xs font-normal text-muted-foreground">{row.path}</span>}
                </button>
              </li>
            ))}
          </ul>
          {!results.length && <p role="status">{labels.noResults}</p>}
          {(results.length > limit || book.more) && (
            <Button
              className="ui-control w-fit"
              type="button"
              variant="outline"
              onClick={() => {
                if (results.length > limit) setLimit(limit + 10);
                else search(false);
              }}
            >
              {labels.more}
            </Button>
          )}
        </form>
      </NativeDisclosure>
      <div className="grid min-w-0 content-start gap-x-6 gap-y-4 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <h4 className="font-semibold">
            {copy.outgoing} · {current.links.length}
          </h4>
          <ul className={current.links.length > 6 ? 'max-h-80 divide-y overflow-y-auto' : 'divide-y'}>
            {current.links.map((link) => {
              const { outcome } = link;
              const destination = 'occurrenceId' in outcome ? outcome.occurrenceId : null;
              return (
                <li key={link.optionId} className="flex min-w-0 items-center justify-between gap-1 py-1">
                  <button
                    className="ui-touch-target grid min-w-0 flex-1 rounded py-1 text-start wrap-anywhere hover:underline"
                    type="button"
                    title={copy.source}
                    onClick={() => jump(link)}
                  >
                    <span>{link.label}</span>
                    <span className="text-xs text-muted-foreground">{labels[outcome.kind]}</span>
                  </button>
                  {destination && (
                    <button
                      type="button"
                      title={copy.inspect}
                      onClick={() =>
                        !book.more && !book.directory.has(destination)
                          ? jump({ ...link, reason: 'missing' })
                          : select(destination)
                      }
                      className="ui-touch-target flex max-w-[55%] items-center gap-1 rounded px-1 text-end text-sm hover:bg-muted"
                    >
                      {outcome.kind === 'call' && <CornerUpLeft className="size-3 shrink-0" aria-hidden />}
                      <span className="min-w-0 wrap-anywhere">{title(destination)}</span>
                      <ChevronRight className="size-3 shrink-0" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <div className="grid gap-1">
            <h4 className="font-semibold">
              {copy.incoming} · {incoming.length}
            </h4>
            <p className="text-muted-foreground">
              {copy.checked} · {seen.size}/{loaded}
              {book.more && '+'}
            </p>
            {!complete && (
              <Button className="ui-control-sm w-fit" size="sm" type="button" variant="outline" onClick={scan}>
                {index.size === 1 ? copy.scan : copy.more}
              </Button>
            )}
            <ul className="max-h-48 overflow-y-auto">
              {incoming.map((link) => (
                <li key={link.occurrenceId + link.optionId}>
                  <button
                    type="button"
                    className="ui-touch-target rounded py-1 text-start wrap-anywhere hover:underline"
                    onClick={() => jump(link)}
                  >
                    {title(link.occurrenceId)} · {link.label}{' '}
                    <span className="text-muted-foreground">· {labels[link.outcome.kind]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <NativeDisclosure label={copy.references + ' · ' + refs.length} className="min-w-0">
            <ul className="max-h-52 overflow-y-auto">
              {refs.map((reference) => {
                const { address, label } = reference;
                return (
                  <li
                    key={[
                      address.occurrenceId,
                      address.optionId ?? address.alternativeId,
                      address.ruleGroup,
                      address.ruleRow,
                    ].join('/')}
                  >
                    <button
                      type="button"
                      onClick={() => jump(address)}
                      className="ui-touch-target grid gap-0.5 rounded py-1 text-start wrap-anywhere hover:underline"
                    >
                      <span>
                        {address.occurrenceId !== focus && title(address.occurrenceId) + ' · '}
                        {label}
                      </span>
                      <span className="text-xs text-muted-foreground">{referenceLabel(book, reference)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </NativeDisclosure>
          {!!unattached.length && (
            <NativeDisclosure label={copy.unattached}>
              {unattached.map(({ occurrenceId }) => (
                <button
                  type="button"
                  className="ui-touch-target block text-start hover:underline"
                  key={occurrenceId}
                  onClick={() => select(occurrenceId)}
                >
                  {title(occurrenceId)}
                </button>
              ))}
            </NativeDisclosure>
          )}
          {issues.map(({ address, kind }) => (
            <p key={address.occurrenceId} className="text-destructive">
              {title(address.occurrenceId)} · {copy[kind]}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
