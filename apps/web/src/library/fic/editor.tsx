import type { FicDraft, FicItem, FicPoint } from '@rezics/operations/fic';
import { ficSourceLink } from '@rezics/operations/fic-source';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ficCopy } from './copy';
import { editCopy } from './edit-copy';
import { ficDraft } from './model';
import { FicChoice, FicPointFields, FicSubjects } from './point';
import { readCopy } from './read-copy';
import { sourceCopy } from './source-copy';
import { control, useFic, useFicEdit } from './visit';

const short = ['author', 'version', 'language', 'fandom', 'relationship', 'note', 'reason'] as const;
const numbers = ['chapters', 'words'] as const;

function fields(form: HTMLFormElement) {
  const data = new FormData(form);
  const text = (key: string) => String(data.get(key) ?? '').trim();
  const draft: FicDraft = { label: text('label') };
  for (const key of short) {
    const value = text(key);
    if (value) draft[key] = value;
  }
  for (const key of numbers) if (text(key)) draft[key] = Number(text(key));
  for (const key of ['tags', 'characters', 'warnings'] as const) {
    const entries = text(key)
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (entries.length) draft[key] = entries;
  }
  return draft;
}

export function FicEditor({
  item,
  seed,
  close,
  saved,
  reload,
}: {
  item?: FicItem | undefined;
  seed?: Partial<FicDraft> | undefined;
  close: () => void;
  saved: (id: string) => void;
  reload?: () => void;
}) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const { shelf } = useFic();
  const { save, failure, busy, issue } = useFicEdit();
  const initial: Partial<FicDraft> = item ? ficDraft(item) : (seed ?? {});
  const [link, setLink] = useState(initial.source ?? '');
  const linkInput = useRef<HTMLInputElement>(null);
  const linkChange = useId();
  const [completion, publish] = useState<NonNullable<FicDraft['completion']> | 'unspecified'>(
    initial.completion ?? 'unspecified',
  );
  const [none, noWarnings] = useState(initial.warnings?.length === 0);
  const [rating, rate] = useState(initial.rating ? String(initial.rating) : 'unspecified');
  const [waiting, setWait] = useState<FicPoint | undefined>(initial.waiting);
  const [canon, setCanon] = useState<FicPoint | undefined>(initial.canon);
  const [work, chooseWork] = useState<string | undefined>(initial.subjectId);
  const [original, chooseOriginal] = useState<string | undefined>(initial.fandomId);
  const [people, choosePeople] = useState<string[]>(initial.characterIds ?? []);
  const [retry, remember] = useState<FicDraft>();
  const source = ficSourceLink(link.trim());
  const badLink = !!link.trim() && !source;
  const locked = busy || failure === 'unknown';
  const canCompare = !locked && (!failure || failure === 'invalid' || failure === 'storage');
  const savedLink = canCompare && item?.readings?.length && item.source !== source ? item.source : undefined;
  const saveLabel = shelf.kind === 'device' ? copy.saveHere : text.save;
  const personal = !!(initial.note || initial.rating);
  const catalogue = !!(initial.subjectId || initial.fandomId || initial.characterIds?.length);

  return (
    <form
      className="max-w-2xl min-w-0 space-y-4 text-sm"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        if (failure === 'unknown' && retry) {
          void save({ item, draft: retry }, saved);
          return;
        }
        if (badLink || busy) return;
        const draft = fields(event.currentTarget);
        if (source) draft.source = source;
        if (completion === 'complete' || completion === 'ongoing') draft.completion = completion;
        if (rating !== 'unspecified') draft.rating = Number(rating);
        if (none) draft.warnings = [];
        if (work) draft.subjectId = work;
        if (original) draft.fandomId = original;
        if (people.length) draft.characterIds = people;
        if (waiting) draft.waiting = { ...waiting, version: waiting.version.trim() };
        if (canon) draft.canon = { ...canon, version: canon.version.trim() };
        if (initial.readings?.length) draft.readings = initial.readings;
        // New records can only gain group references through the exact post's private keep action.
        if (item?.postIds?.length) draft.postIds = item.postIds;
        remember(draft);
        void save({ item, draft }, saved);
      }}
    >
      <header className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">{item ? copy.edit : text.add}</h2>
        {!item && <p className="leading-relaxed text-muted-foreground">{edit.required}</p>}
      </header>
      <fieldset className="min-w-0 space-y-3" disabled={locked}>
        <label className="grid gap-1 font-medium">
          {text.label}
          <Input name="label" maxLength={160} required pattern=".*\S.*" defaultValue={initial.label} />
        </label>
        <div className="min-w-0 space-y-1">
          <label className="grid gap-1 font-medium">
            {text.source} · {edit.optional}
            <Input
              ref={linkInput}
              name="source"
              type="url"
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              dir="ltr"
              maxLength={2048}
              value={link}
              aria-invalid={badLink}
              aria-describedby={savedLink ? linkChange : undefined}
              placeholder="https://"
              onChange={(event) => setLink(event.target.value)}
            />
          </label>
          {badLink ? (
            <p role="alert" className="text-destructive">
              {sourceCopy[locale].bad}
            </p>
          ) : (
            source && <p className="text-muted-foreground">{edit.reviewLink}</p>
          )}
          {savedLink ? (
            <>
              <div id={linkChange} className="space-y-1">
                <dl className="grid grid-cols-[fit-content(35%)_minmax(0,1fr)] gap-x-3 gap-y-1 [&>dt]:font-medium">
                  {source && (
                    <>
                      <dt>{edit.newLink}</dt>
                      <dd dir="ltr" className="wrap-anywhere">
                        {source}
                      </dd>
                    </>
                  )}
                  <dt>{edit.savedLink}</dt>
                  <dd dir="ltr" className="wrap-anywhere">
                    {savedLink}
                  </dd>
                </dl>
                <p>{edit.keepReadings}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className={control}
                aria-describedby={linkChange}
                onClick={() => {
                  setLink(savedLink);
                  linkInput.current?.focus();
                }}
              >
                {edit.restoreLink}
              </Button>
            </>
          ) : (
            source && (
              <bdi dir="ltr" className="text-muted-foreground wrap-anywhere">
                {source}
              </bdi>
            )
          )}
        </div>
        <label className="grid gap-1 font-medium">
          {text.reason} · {edit.optional}
          <Textarea name="reason" maxLength={500} rows={2} defaultValue={initial.reason} />
        </label>
        <div className="grid min-w-0 gap-1">
          <FicPointFields label={text.waitFor} value={waiting} onChange={setWait} disabled={locked} />
          {(waiting || canon) && (
            <FicPointFields label={text.canon} value={canon} onChange={setCanon} disabled={locked} initial={waiting} />
          )}
          {(waiting || canon) && <p className="max-w-prose text-muted-foreground">{copy.progressHelp}</p>}
        </div>
        <div className="divide-y border-y">
          <NativeDisclosure label={edit.version}>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {(['author', 'version', 'language'] as const).map((key) => (
                <label className="grid gap-1 font-medium" key={key}>
                  {text[key]}
                  <Input name={key} maxLength={key === 'language' ? 64 : 160} defaultValue={initial[key]} />
                </label>
              ))}
              <FicChoice
                label={text.completion}
                value={completion}
                options={(['unspecified', 'ongoing', 'complete'] as const).map((key) => ({
                  value: key,
                  label: text[key],
                }))}
                onChange={publish}
                disabled={locked}
              />
              {numbers.map((key) => (
                <label className="grid gap-1 font-medium" key={key}>
                  {text[key]}
                  <Input
                    name={key}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={key === 'words' ? 1000000000 : 1000000}
                    defaultValue={initial[key]}
                  />
                </label>
              ))}
            </div>
          </NativeDisclosure>
          <NativeDisclosure label={edit.topics}>
            <div className="grid min-w-0 gap-3">
              <label className="grid gap-1 font-medium">
                {text.fandom}
                <Input name="fandom" maxLength={160} defaultValue={initial.fandom} />
              </label>
              <label className="grid gap-1 font-medium">
                {text.relationship}
                <Input name="relationship" maxLength={160} defaultValue={initial.relationship} />
                <span className="font-normal text-muted-foreground">{edit.pair}</span>
              </label>
              {(['characters', 'tags', 'warnings'] as const).map((key) => (
                <label key={key} className="grid gap-1 font-medium">
                  {text[key]} · {edit.one}
                  <Textarea
                    name={key}
                    maxLength={2600}
                    rows={2}
                    disabled={key === 'warnings' && none}
                    placeholder={key === 'warnings' ? (none ? text.noWarnings : text.unknownWarnings) : ''}
                    defaultValue={initial[key]?.join('\n')}
                  />
                </label>
              ))}
              <label className="ui-control inline-flex items-center gap-2">
                <NativeCheckbox checked={none} onChange={(event) => noWarnings(event.currentTarget.checked)} />
                {text.noWarnings}
              </label>
            </div>
          </NativeDisclosure>
          <NativeDisclosure label={edit.records} open={catalogue}>
            <div className="grid min-w-0 gap-3">
              <FicSubjects
                label={edit.work}
                ids={work ? [work] : []}
                disabled={locked}
                onChange={(ids) => chooseWork(ids[0])}
              />
              <FicSubjects
                label={edit.original}
                ids={original ? [original] : []}
                disabled={locked}
                onChange={(ids) => chooseOriginal(ids[0])}
              />
              <FicSubjects label={edit.people} ids={people} characters disabled={locked} onChange={choosePeople} />
            </div>
          </NativeDisclosure>
          <NativeDisclosure label={edit.private} open={personal}>
            <div className="grid min-w-0 gap-3">
              <label className="grid gap-1 font-medium">
                {text.note}
                <Textarea rows={4} maxLength={2000} name="note" defaultValue={initial.note} />
              </label>
              <FicChoice
                label={text.rating}
                value={rating}
                onChange={rate}
                disabled={locked}
                options={['unspecified', '1', '2', '3', '4', '5'].map((value) => ({
                  value,
                  label: value === 'unspecified' ? text.unspecified : value + ' / 5',
                }))}
              />
            </div>
          </NativeDisclosure>
        </div>
      </fieldset>
      {shelf.kind === 'device' && <p className="max-w-prose leading-relaxed text-muted-foreground">{copy.guest}</p>}
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {failure === 'changed' && reload ? (
          <Button className={control} type="button" onClick={reload}>
            {copy.reload}
          </Button>
        ) : (
          <Button type="submit" className={control} disabled={busy || badLink}>
            {failure === 'unknown' ? text.retry : saveLabel}
          </Button>
        )}
        <Button type="button" className={control} variant="outline" disabled={busy} onClick={close}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}
