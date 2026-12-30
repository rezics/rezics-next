import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { control } from '../visit';
import type { FicPoint } from '@rezics/operations/fic';
import { isFicAttachment, type FicAttachment, type FicWords } from '@rezics/operations/fic-post';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AccountChoiceLabel, AccountPicker, type AccountChoice } from '../../../accounts/account-picker';
import { RealmPicker, type RealmChoice } from '../../../community/realm-picker';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { csrfHeaders } from '../../../session/browser-state';
import { contentSubjectPreset, searchContentSubjects } from '../../../threads/content-subject-search';
import { FicChoice, FicPointFields, formatFicPoint } from '../point';
import { FicNoticePicker } from '../source-notice';
import { readFicAudience, type Audience, type Change, type Entry } from './actions';
import { Confirm, type Delivery } from './delivery';
import { Wording } from './wording';

function targetOf({ post }: Entry) {
  return { threadId: post.threadId, postId: post.postId, revisionId: post.revisionId };
}
type Destination = { source: string; sourceNotice: { postId: string; revisionId: string } };
type Selection = {
  kind: FicWords['kind'];
  entry?: Entry;
  edit?: boolean;
  realmId?: string | undefined;
  refresh: () => void;
};

export function Write({ entry, edit, realmId, kind, refresh, ...delivery }: Selection & Delivery) {
  const { viewer, labels, isCurrent, cancel } = delivery;
  const locale = getLocale();
  const post = entry?.post;
  const previous = edit ? post?.words : undefined;
  const context = previous?.kind === 'reply' ? undefined : previous;
  const book = context?.kind === 'recommendation' ? context : undefined;
  const [choice, setChoice] = useState<RealmChoice | null>(null);
  const [prefill, setPrefill] = useState(realmId);
  const [picking, setPicking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const selected = entry?.group.realmId ?? choice?.realmId ?? prefill;
  const [observed, setObserved] = useState<Audience | null>();
  const current = useRef(isCurrent);
  current.current = isCurrent;
  useEffect(() => {
    setObserved(undefined);
    if (!selected || entry) return;
    const controller = new AbortController();
    void readFicAudience({
      data: { viewer, locale, realmId: selected },
      headers: csrfHeaders(),
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted && current.current()) setObserved(value);
      })
      .catch(() => {
        if (!controller.signal.aborted && current.current()) setObserved(null);
      });
    return () => controller.abort();
  }, [selected, viewer, locale, entry, attempt]);
  const group = entry?.group ?? (observed?.realmId === selected ? observed : undefined);
  const [mention, setMention] = useState<AccountChoice | null>(null);
  const [waiting, setWaiting] = useState<FicPoint | undefined>(edit ? post?.waiting : undefined);
  const [completion, setCompletion] = useState<'unspecified' | 'complete' | 'ongoing'>(
    book?.completion ?? 'unspecified',
  );
  const [notice, setNotice] = useState<Destination | undefined>(
    book?.source && book.sourceNotice ? { source: book.source, sourceNotice: book.sourceNotice } : undefined,
  );
  const [later, setLater] = useState(!!edit && !!post?.remark);
  const preset = (id: string) =>
    contentSubjectPreset(id, entry?.subjects.find((row) => row.id === id)?.label ?? labels.unspecified);
  const [characters, setCharacters] = useState<EntityPickerSubject[]>(() => context?.characterIds?.map(preset) ?? []);
  const [fic, setFic] = useState<EntityPickerSubject[]>(() => (book?.subjectId ? [preset(book.subjectId)] : []));
  const [original, setOriginal] = useState<EntityPickerSubject[]>([]);
  const [fandom, setFandom] = useState(context?.fandom ?? '');
  const [overLimit, setOverLimit] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [review, setReview] = useState<{ draft: FicAttachment; change: Change }>();
  const start = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const recommendation = kind === 'recommendation';
  const heading = edit
    ? labels.correct
    : kind === 'request'
      ? labels.ask
      : recommendation
        ? labels.suggest
        : labels.respond;
  useEffect(() => {
    start.current?.focus();
  }, [review]);

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isCurrent() || !group?.publishing || review || picking) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    const optional = (name: string) => (field(name) ? { [name]: field(name) } : {});
    const recipient = edit ? previous?.mention : mention?.id;
    const base = { text: field('text'), ...(recipient ? { mention: recipient } : {}) };
    const style = {
      ...(fandom.trim() ? { fandom: fandom.trim() } : {}),
      ...(characters.length ? { characterIds: characters.map((item) => item.id) } : {}),
    };
    const words: FicWords =
      kind === 'reply'
        ? { kind, ...base }
        : kind === 'request'
          ? { kind, ...base, ...style }
          : {
              kind,
              ...base,
              ...style,
              title: field('title'),
              ...optional('relationship'),
              ...optional('language'),
              ...optional('warnings'),
              ...(completion === 'unspecified' ? {} : { completion }),
              ...(fic[0] ? { subjectId: fic[0].id } : notice),
            };
    const parentRevisionId = edit ? post?.parentRevisionId : post?.revisionId;
    const draft: FicAttachment = {
      realmId: group.realmId,
      realmRevisionId: group.revisionId,
      ...(parentRevisionId ? { parentRevisionId } : {}),
      words,
      ...(waiting ? { waiting } : {}),
      ...(later ? { remark: { text: field('remark'), after: Number(field('after')) } } : {}),
    };
    if (!isFicAttachment(draft)) return setInvalid(true);
    setInvalid(false);
    setReview({
      draft,
      change: entry
        ? { action: edit ? 'edit' : 'reply', target: targetOf(entry), fic: draft }
        : { action: 'open', fic: draft },
    });
  }
  function chooseAgain() {
    setChoice(null);
    setPrefill(undefined);
    setObserved(undefined);
    setPicking(false);
  }
  function reread() {
    if (entry) {
      refresh();
      return;
    }
    setReview(undefined);
    setObserved(undefined);
    setAttempt((v) => v + 1);
  }
  const audience = group && (
    <p className="text-sm wrap-anywhere">
      <span className="text-muted-foreground">{labels.group}</span> · <bdi className="font-semibold">{group.title}</bdi>
    </p>
  );

  return (
    <section className="max-w-prose min-w-0 space-y-3 border-t pt-4 wrap-anywhere" aria-labelledby={id}>
      <h3 id={id} ref={start} tabIndex={-1} className="font-semibold outline-none">
        {review ? labels.review : heading}
      </h3>
      <form autoComplete="off" onSubmit={prepare} hidden={!!review}>
        <fieldset className="min-w-0 space-y-4 text-sm" disabled={!!review}>
          {entry || prefill ? (
            <div className="flex flex-wrap items-center justify-between gap-1">
              {audience}
              {!entry && (
                <Button type="button" className={control} variant="ghost" onClick={chooseAgain}>
                  {labels.remove}
                </Button>
              )}
            </div>
          ) : (
            <RealmPicker
              label={labels.group}
              viewer={viewer}
              value={choice}
              onEditingChange={setPicking}
              onValueChange={setChoice}
            />
          )}
          {selected && observed === undefined && !entry ? <p role="status">{m.access_loading()}</p> : null}
          {selected && !group?.publishing && (observed !== undefined || entry) ? (
            <div role="alert">
              <p>{labels.choose}</p>
              <Button type="button" variant="outline" className={control} onClick={reread}>
                {labels.retry}
              </Button>
            </div>
          ) : null}
          {recommendation && (
            <label className="grid gap-1 font-medium">
              {labels.title}
              <Input name="title" required maxLength={160} defaultValue={book?.title} dir="auto" />
            </label>
          )}
          <label className="grid gap-1 font-medium">
            {kind === 'request' ? labels.what : recommendation ? labels.why : labels.reply}
            <Textarea name="text" required rows={3} maxLength={1000} defaultValue={previous?.text} dir="auto" />
          </label>
          {kind !== 'reply' && (
            <DisclosureSection label={labels.context} open={!!context}>
              <div className="space-y-3">
                <div className="space-y-2">
                  <p className="font-medium">{labels.original}</p>
                  <EntityPicker
                    label={labels.original}
                    src={coverSrc}
                    value={original}
                    search={(query, signal) => searchContentSubjects(query, signal, undefined, isCurrent)}
                    onValueChange={(items) => {
                      setOriginal(items);
                      if (items[0]) setFandom(items[0].title.slice(0, 160));
                    }}
                  />
                </div>
                <label className="grid gap-1 font-medium">
                  {labels.fandom}
                  <Input
                    maxLength={160}
                    value={fandom}
                    onChange={(event) => {
                      setFandom(event.target.value);
                      setOriginal([]);
                    }}
                    dir="auto"
                  />
                </label>
                <div className="space-y-2">
                  <p className="font-medium">{labels.characters}</p>
                  <EntityPicker
                    label={labels.characters}
                    src={coverSrc}
                    multiple
                    value={characters}
                    search={(query, signal) => searchContentSubjects(query, signal, 'wd:Q95074', isCurrent)}
                    onValueChange={(items) => {
                      setOverLimit(items.length > 4);
                      if (items.length <= 4) setCharacters(items);
                    }}
                  />
                  {overLimit && <p role="alert">{m.thread_discussion_subject_limit({ limit: 4 })}</p>}
                </div>
                {recommendation && (
                  <>
                    <label className="grid gap-1 font-medium">
                      {labels.relationship}
                      <Input name="relationship" maxLength={160} defaultValue={book?.relationship} dir="auto" />
                    </label>
                    <label className="grid gap-1 font-medium">
                      {labels.language}
                      <Input name="language" maxLength={64} defaultValue={book?.language} dir="auto" />
                    </label>
                    <FicChoice
                      label={labels.completion}
                      value={completion}
                      options={(['unspecified', 'ongoing', 'complete'] as const).map((value) => ({
                        value,
                        label: labels[value],
                      }))}
                      onChange={setCompletion}
                    />
                    <label className="grid gap-1 font-medium">
                      {labels.warnings}
                      <Input name="warnings" maxLength={300} defaultValue={book?.warnings} dir="auto" />
                    </label>
                  </>
                )}
              </div>
            </DisclosureSection>
          )}
          {recommendation && (
            <>
              {!notice && (
                <div className="space-y-2">
                  <p className="font-medium">{labels.work}</p>
                  <EntityPicker
                    label={labels.work}
                    src={coverSrc}
                    value={fic}
                    search={(query, signal) => searchContentSubjects(query, signal, undefined, isCurrent)}
                    onValueChange={setFic}
                  />
                </div>
              )}
              {!fic.length && <FicNoticePicker value={notice} onChange={setNotice} />}
              <div>
                <FicPointFields label={labels.boundary} value={waiting} onChange={setWaiting} />
                {waiting && <p className="text-muted-foreground">{labels.visible}</p>}
              </div>
              <div className="space-y-1">
                <label className="ui-control flex cursor-pointer items-center gap-2 font-medium">
                  <NativeCheckbox checked={later} onChange={(event) => setLater(event.target.checked)} />
                  {labels.laterNote}
                </label>
                {later && (
                  <div className="space-y-3 border-s-2 ps-4">
                    <label className="grid gap-1 font-medium">
                      {labels.after}
                      <Input
                        name="after"
                        required
                        type="number"
                        min={1}
                        max={1000000}
                        inputMode="numeric"
                        defaultValue={post?.remark?.after}
                      />
                    </label>
                    <label className="grid gap-1 font-medium">
                      {labels.noteText}
                      <Textarea name="remark" required maxLength={1000} defaultValue={post?.remark?.text} dir="auto" />
                    </label>
                  </div>
                )}
              </div>
            </>
          )}
          {!edit && (
            <AccountPicker
              viewer={viewer}
              name="mention"
              label={labels.mention}
              kind="actor"
              required={false}
              exclude={[viewer]}
              onChange={setMention}
            />
          )}
          <p className="text-muted-foreground">{labels.audience}</p>
          {invalid && (
            <p role="alert" className="text-destructive">
              {labels.invalid}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className={control} disabled={!group?.publishing || picking}>
              {labels.review}
            </Button>
            <Button type="button" className={control} variant="ghost" onClick={cancel}>
              {labels.cancel}
            </Button>
          </div>
        </fieldset>
      </form>
      {review && (
        <>
          {entry && !edit && (
            <p className="text-sm">
              {labels.parent} · <bdi className="font-medium">{entry.author ?? m.lifecycle_unnamed_account()}</bdi>
            </p>
          )}
          {mention ? (
            <AccountChoiceLabel account={mention} />
          ) : edit && previous?.mention ? (
            <p>
              → <bdi>{entry?.recipient ?? m.lifecycle_unnamed_account()}</bdi>
            </p>
          ) : null}
          {review.draft.waiting && (
            <p className="text-sm">
              {labels.boundary} · <bdi>{formatFicPoint(review.draft.waiting, locale)}</bdi>
            </p>
          )}
          <Wording
            words={review.draft.words}
            labels={labels}
            subjects={[...fic, ...characters].map((item) => ({ id: item.id, label: item.title }))}
          />
          {review.draft.remark && (
            <section className="border-s-2 ps-4">
              <p className="text-sm font-medium">
                {labels.after} {review.draft.remark.after.toLocaleString(locale)}
              </p>
              <p dir="auto" className="whitespace-pre-wrap">
                {review.draft.remark.text}
              </p>
            </section>
          )}
          {audience}
          <p className="text-sm text-muted-foreground">{labels.audience}</p>
          <Confirm {...delivery} cancel={() => setReview(undefined)} change={review.change} refresh={reread} />
        </>
      )}
    </section>
  );
}
