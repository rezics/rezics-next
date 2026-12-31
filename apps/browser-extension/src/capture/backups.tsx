import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, FileInput, HardDrive } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';
import { createBackup, planRestore, readBackup, type Backup, type Restore } from './backup';
import { location } from './highlights';
import { placeLabel, progress } from './position';
import { readingParts, type ResearchSet } from './saved';

type Review = { backup: Backup } & ({ blob: Blob } | { file: File; plan: Restore });

function soleSet({ sets, clips }: Backup) {
  return sets.length === 1 && sets[0]!.members.length === clips.length ? sets[0] : undefined;
}

function count(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's');
}

function totals({ clips, sets }: Backup | Restore['additions']) {
  return count(clips.length, 'clip') + ' and ' + count(sets.length, 'set');
}

function contents(backup: Backup) {
  const { clips } = backup;
  return [
    totals(backup),
    count(
      clips.reduce((n, clip) => n + (clip.highlights?.length ?? 0), 0),
      'highlight',
    ),
    count(clips.filter((c) => c.note.trim()).length, 'annotation'),
    clips.filter((c) => c.reading).length + ' in Read later',
  ].join(' · ');
}

function RecordDetails({ item }: { item: Backup['clips'][number] }) {
  const body = item.quote?.exact ?? item.markdown;
  const parts = readingParts(body);
  return (
    <div className="stack">
      <small>
        {[item.author, item.site, item.published].filter(Boolean).join(' · ')}
        <br />
        {item.captured} · {item.url}
      </small>
      {item.reading && (
        <p>
          Read later · {progress(item.reading)} · {placeLabel(item.reading, parts)}
        </p>
      )}
      {item.originalTitle && item.originalTitle !== item.title && <p>Originally “{item.originalTitle}”</p>}
      {item.note && (
        <div>
          <strong>Annotation</strong>
          <pre>{item.note}</pre>
        </div>
      )}
      {item.tags && <p>Tags · {item.tags}</p>}
      {item.subjectId && (
        <p>
          Subject · {item.subjectHint} {item.subjectId}
        </p>
      )}
      {item.identifiers.map(({ source, value }, i) => (
        <small key={i}>
          {source} · {value}
        </small>
      ))}
      {item.highlights?.map((mark) => (
        <div key={mark.start}>
          <small>{location(parts, mark.start).label}</small>
          <pre>“{body.slice(mark.start, mark.end)}”</pre>
          {mark.note && <pre>{mark.note}</pre>}
        </div>
      ))}
      {item.quote?.prefix && <small>Before passage · {item.quote.prefix}</small>}
      {body && (
        <pre className="clip-passage" tabIndex={0}>
          {body}
        </pre>
      )}
      {item.quote?.suffix && <small>After passage · {item.quote.suffix}</small>}
    </div>
  );
}

function ClipDetail({ review, index }: { review: Review; index: number }) {
  const [opened, show] = useState(false);
  const item = review.backup.clips[index]!;
  const status = 'plan' in review && review.plan.status[index];
  const onlySet = soleSet(review.backup);
  return (
    <NativeDisclosure
      onToggle={(e) => show(e.currentTarget.open)}
      label={
        <span>
          #{index + 1} · <bdi>{item.title}</bdi>
          {status && ' · ' + status}
          <small>
            {!onlySet && new URL(item.url).host + ' · '}
            {item.mode === 'selection' ? 'passage' : item.mode}
            {item.reading && ' · Part ' + (item.reading.part + 1)}
            {!!item.highlights?.length && ' · ' + count(item.highlights.length, 'highlight')}
          </small>
          {onlySet && (
            <>
              <small dir="ltr">{item.url}</small>
              {!opened && item.note && (
                <span className="line-clamp-2" dir="auto">
                  {item.note}
                </span>
              )}
            </>
          )}
        </span>
      }
    >
      {opened && <RecordDetails item={item} />}
    </NativeDisclosure>
  );
}

function Inventory({ review, ordered }: { review: Review; ordered: boolean }) {
  const { clips, sets } = review.backup;
  const plan = 'plan' in review ? review.plan : undefined;
  const [view, choose] = useState('Clips');
  const [start, page] = useState(0);
  const step = 10;
  const records = clips.map((_, index) => ({ index, group: false }));
  const groups = sets.map((_, index) => ({ index, group: true }));
  const conflicts = plan
    ? [
        ...groups.filter(({ index }) => plan.sets[index]!.add && plan.sets[index]!.record.name !== sets[index]!.name),
        ...records.filter(({ index }) => plan.status[index] === 'Keep both'),
      ]
    : [];
  const lists = { Clips: records, Sets: groups, Conflicts: conflicts };
  const items = view === 'Sets' ? groups : view === 'Conflicts' ? conflicts : records;
  return (
    <div className="stack">
      {ordered ? (
        <h2>Clips in set order</h2>
      ) : (
        <div className="row gap-0" role="group" aria-label="Backup contents">
          {Object.entries(lists).map(
            ([label, list]) =>
              list.length > 0 && (
                <Button
                  key={label}
                  className="ui-control-sm"
                  size="sm"
                  variant="ghost"
                  aria-pressed={view === label}
                  onClick={() => {
                    choose(label);
                    page(0);
                  }}
                >
                  {label} ({list.length})
                </Button>
              ),
          )}
        </div>
      )}
      <OffsetPageNavigation label="Backups" offset={start} onOffsetChange={page} total={items.length} size={step} />
      <div key={view + start}>
        {items.slice(start, start + step).map(({ index, group }) => {
          if (!group) return <ClipDetail key={index} index={index} review={review} />;
          const item = sets[index]!;
          const target = plan?.sets[index];
          const change =
            target &&
            (!target.add
              ? ' · Already here'
              : target.record.name === item.name
                ? ' · Add'
                : ' → ' + target.record.name);
          return (
            <NativeDisclosure
              key={'set' + index}
              label={
                <span>
                  <bdi>{item.name}</bdi>
                  {change}
                </span>
              }
            >
              <ol className="stack list-decimal ps-6">
                {item.members.map((n) => (
                  <li key={n}>
                    #{n + 1} · {clips[n]!.title}
                    <small>{clips[n]!.url}</small>
                    {sets.length === 1 && clips[n]!.note && (
                      <span dir="auto" className="line-clamp-2">
                        {clips[n]!.note}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </NativeDisclosure>
          );
        })}
      </div>
    </div>
  );
}

export function Backups({
  back,
  setBackup,
  openSet,
}: {
  back: (restored: boolean) => void;
  setBackup?: ReturnType<typeof createBackup>;
  openSet?: (set: ResearchSet) => void;
}) {
  const { transferLibrary, selectBackup } = useCapture();
  const { download } = useConversations();
  const [revision, reset] = useState(0);
  const [review, preview] = useState<Review | undefined>(setBackup);
  const [error, fail] = useState('');
  const [busy, wait] = useState('');
  const [result, finish] = useState('');
  const [approved, allow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const plan = review && 'plan' in review ? review.plan : undefined;
  const additions = plan?.additions;
  const empty = additions && !additions.clips.length && !additions.sets.length;
  const single = review && soleSet(review.backup);
  const destination = single && plan?.sets[0]!.record;
  const returnToSet = destination && openSet && (
    <div className="row">
      <Button size="sm" className="ui-control-sm" onClick={() => openSet(destination)}>
        Open set
      </Button>
      <bdi>{destination.name}</bdi>
    </div>
  );

  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [review, error, result]);

  async function run(message: string, action: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController();
    request.current = controller;
    wait(message);
    fail('');
    allow(false);
    try {
      await action(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error && !(e instanceof DOMException)
            ? e.message
            : 'Cannot access local files or storage. No changes saved. Check permissions and try again.',
        );
    } finally {
      request.current = null;
      wait('');
    }
  }

  function open(file: File) {
    void run('Checking backup…', async (signal) => {
      const backup = await readBackup(file);
      signal.throwIfAborted();
      const local = await transferLibrary(signal);
      preview({ file, backup, plan: planRestore(backup, local) });
      reset((previous) => previous + 1);
    });
  }

  function title() {
    if (setBackup) return 'Private set backup';
    if (result) return plan ? 'Library restored' : 'Private backup';
    if (!review) return 'Library backups';
    return plan ? 'Review restore' : 'Review backup';
  }

  function confirm() {
    if (!review || !approved || busy) return;
    if ('blob' in review) {
      void run('Preparing download…', async () => {
        const prefix = setBackup ? 'connect-private-set-' : 'connect-private-';
        download(prefix + new Date().toISOString().slice(0, 10) + '.json', review.blob);
        finish('Download requested. Check your downloads and keep the file private.');
      });
    } else {
      void run('Restoring library…', async (signal) => {
        await transferLibrary(signal, review.plan);
        finish('Added ' + totals(review.plan.additions) + ' on this device. Existing items are unchanged.');
      });
    }
  }

  return (
    <section className="stack">
      <div className="row justify-between">
        <h1 ref={heading} tabIndex={-1}>
          {title()}
        </h1>
        <Button
          size="sm"
          className="ui-control-sm"
          variant="ghost"
          disabled={!!busy}
          onClick={() => {
            if (setBackup || !review || result) back(!!result && !!plan);
            else {
              preview(undefined);
              allow(false);
              fail('');
            }
          }}
        >
          <ArrowLeft aria-hidden />
          {review && !result ? 'Cancel' : setBackup ? 'Back to set' : 'Clip library'}
        </Button>
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      {result ? (
        <>
          <p role="status">{result}</p>
          {returnToSet}
          {setBackup && <p>In the other browser, open Saved → Backups → Choose backup.</p>}
        </>
      ) : !review ? (
        <>
          <p>
            Move saved clips between browsers with a private JSON file. Connect works locally without visiting the
            sources.
          </p>
          <div className="clip-composition">
            <div className="stack items-start">
              <h2>Back up saved clips</h2>
              <p>
                Include every saved clip and research set, even outside the current search. Conversations and site
                templates stay here.
              </p>
              <p>For just one set, open it in Research sets and choose Back up set.</p>
              <Button
                size="sm"
                className="ui-control-sm"
                variant="outline"
                disabled={!!busy}
                onClick={() =>
                  void run('Reading library…', async (signal) => {
                    preview(createBackup(await transferLibrary(signal)));
                  })
                }
              >
                <HardDrive aria-hidden />
                Review library
              </Button>
            </div>
            <div className="stack items-start">
              <h2>Restore from a file</h2>
              <p>Choose your own backup and review additions before saving. Existing clips and sets stay intact.</p>
              <input
                ref={input}
                hidden
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = selectBackup(e.currentTarget.files?.[0]);
                  e.currentTarget.value = '';
                  if (file) open(file);
                }}
              />
              <Button
                size="sm"
                className="ui-control-sm"
                variant="outline"
                disabled={!!busy}
                onClick={() => {
                  const sample = selectBackup();
                  if (sample) open(sample);
                  else input.current?.click();
                }}
              >
                <FileInput aria-hidden />
                Choose backup
              </Button>
            </div>
          </div>
          <small>
            Up to 5,000 clips, 1,000 sets and 16 MiB. For a shared passage, use Read later → Open passage file.
          </small>
        </>
      ) : (
        <div className="clip-composition">
          <div className="stack items-start clip-preview">
            {'file' in review && <strong dir="auto">{review.file.name}</strong>}
            {single && <h2 dir="auto">{single.name}</h2>}
            <p>{contents(review.backup)}</p>
            {additions ? (
              empty ? (
                <>
                  <p role="status">Everything in this backup is already here.</p>
                  {returnToSet}
                </>
              ) : (
                <>
                  <strong>Add {totals(additions)}</strong>
                  <p>Existing copies stay intact. Different copies from the same address are added separately.</p>
                  {plan?.sets.some((target, i) => target.add && target.record.name !== review.backup.sets[i]!.name) && (
                    <p>Some set names are taken. See Conflicts for new names.</p>
                  )}
                </>
              )
            ) : setBackup ? (
              <>
                <p>
                  This file includes only the named set and its saved clips. Other clips, sets, drafts, conversations
                  and site templates stay here.
                </p>
                <p>
                  Anyone with the unencrypted file can read full addresses, saved text and context, tags, Subject links,
                  reading positions and private notes, regardless of Markdown choices.
                </p>
              </>
            ) : (
              <p>
                Anyone with this unencrypted file can read full addresses, saved text, surrounding words, Subject links,
                tags and private notes. Unfinished highlight drafts stay on this device.
              </p>
            )}
            {!empty &&
              (error && 'file' in review ? (
                <Button className="ui-control-sm" size="sm" disabled={!!busy} onClick={() => open(review.file)}>
                  Review again
                </Button>
              ) : (
                <>
                  <Check checked={approved} set={allow} disabled={!!busy}>
                    {plan
                      ? 'I trust this backup and want to add these items.'
                      : setBackup
                        ? 'Include full addresses and private notes for this set.'
                        : 'Include all clips, private notes and sets.'}
                  </Check>
                  <Button className="ui-control-sm" size="sm" disabled={!approved || !!busy} onClick={confirm}>
                    {plan ? (
                      <>
                        <FileInput aria-hidden />
                        Restore on device
                      </>
                    ) : (
                      <>
                        <Download aria-hidden />
                        Download backup
                      </>
                    )}
                  </Button>
                </>
              ))}
          </div>
          <Inventory key={revision} review={review} ordered={!!setBackup} />
        </div>
      )}
    </section>
  );
}
