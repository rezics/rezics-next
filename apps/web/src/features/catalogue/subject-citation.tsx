import type { SelectedContext } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { browserPublicOrigin } from '../../shell/origin';
import { originalLanguage } from '../../subject/language';
import { fieldLabel, pageText } from '../pages/shared';
import { editionCitation, type EditionCitationInput } from './literary-reader/edition-citation';
import { citationPath, EditionCitationExport } from './literary-reader/edition-citation-export';
import { literaryGrain } from './literary-reader/model';

type Citation = NonNullable<ReturnType<typeof editionCitation>>;
type Reading = EditionCitationInput & {
  routeLabel: string;
  context: SelectedContext | null | undefined;
  realm: string | undefined;
  publicSource: object | undefined;
  admission: string | undefined;
};

const locationLimit = 256;
// HTML counts UTF-16 units. Leave room for one extra full code point so overflow stays visible.
const inputLimit = 2 * (locationLimit + 1);
const textLimit = 8192;
const encoder = new TextEncoder();
const fits = (text: string) => text.length <= textLimit && encoder.encode(text).byteLength <= textLimit;
const line = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();

function bibliography(item: Citation, { definitions, locale }: Reading) {
  const credits = (['author', 'translator', 'illustrator', 'editor', 'contributor'] as const).flatMap((role) => {
    const names = item[role];
    if (!names?.length) return [];
    const label = fieldLabel(pageText(definitions.properties[`schema:${role}`]?.labels, locale), locale).text;
    return label ? [`${label} — ${names.map(({ literal }) => literal).join(', ')}`] : [];
  });
  const issued = item.issued?.['date-parts'][0]?.map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
  const tags = new Set(item.custom.rezics.languageEvidence?.map(({ tag }) => tag));
  const publication = [
    item.publisher,
    issued,
    tags.size ? [...tags].join(', ') : item.language,
    item.ISBN && `ISBN ${item.ISBN}`,
  ];
  return [credits.join(' · '), publication.filter(Boolean).join(' · ')].filter(Boolean).map(line).join('\n');
}

/** Only the anonymous Global page can supply a portable entry. Machine exports retain their existing scope. */
export function SubjectCitations(props: Reading) {
  const { subject, definitions, locale, context, realm, routeLabel, publicSource, reader, admission } = props;
  // A fresh reading can withdraw a credit without changing the Subject's revision.
  const [visit, setVisit] = useState({ publicSource, admission, generation: 0 });
  if (visit.publicSource !== publicSource || visit.admission !== admission) {
    setVisit({ publicSource, admission, generation: visit.generation + 1 });
  }
  if (context && context.id !== subject.context) return null;
  const item = editionCitation(props);
  const isEdition = !!item && literaryGrain(subject.type, definitions) === 'edition';
  const type = definitions.types[subject.type];
  const title =
    publicSource && type && line(item?.title ?? pageText(subject.labels, locale, originalLanguage(subject)).text);
  return (
    <>
      {title && Number.isSafeInteger(subject.revision) && subject.revision > 0 && (
        <CitationDisclosure
          key={JSON.stringify([visit.generation, reader.spoilerLevel, reader.suitability])}
          title={title}
          type={line(fieldLabel(pageText(type?.labels, locale), locale).text)}
          details={() => (item ? bibliography(item, props) : '')}
          revision={subject.revision}
          path={citationPath(subject.id, isEdition ? undefined : locale)}
          locale={locale}
        />
      )}
      {item && <EditionCitationExport {...{ citation: item, isEdition, locale, context, realm, routeLabel }} />}
    </>
  );
}

type Entry = {
  title: string;
  type: string;
  details: () => string;
  revision: number;
  path: string;
  locale: string;
};

function CitationDisclosure({ title, type, details, revision, path, locale }: Entry) {
  const o = { locale: locale as never };
  const id = useId();
  const [preview, setPreview] = useState<{ url: string; details: string | null } | null>();
  const url = preview?.url;
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle');
  const pending = useRef(false);
  const edit = useRef(0);
  const invalid = Array.from(location).length > locationLimit;
  const pinpoint = line(location);
  const compose = (extra: string) =>
    [
      type ? `${title} (${type})` : title,
      extra,
      pinpoint && `${m.subject_citation_reader({}, o)} · ${pinpoint}`,
      `REZICS · ${m.changes_revision({ revision: String(revision) }, o)}`,
      url,
    ]
      .filter(Boolean)
      .join('\n');
  const full = preview ? compose(preview.details ?? '') : '';
  const overflow = !fits(full);
  const shortened = preview?.details === null || (!!preview?.details && overflow);
  const text = shortened ? compose('') : full;
  const available = !!url && (!overflow || (shortened && fits(text)));

  async function copy() {
    if (!available || invalid || pending.current) return;
    const version = edit.current;
    pending.current = true;
    setStatus('pending');
    let result: 'copied' | 'manual';
    try {
      await navigator.clipboard.writeText(text);
      result = 'copied';
    } catch {
      result = 'manual';
    }
    pending.current = false;
    setStatus(edit.current === version ? result : 'idle');
  }

  return (
    <NativeDisclosure
      label={m.subject_citation_open({}, o)}
      className="max-w-2xl"
      onToggle={(event) => {
        if (!event.currentTarget.open || preview) return;
        try {
          const url = new URL(path, browserPublicOrigin()).href;
          const extra = details();
          setPreview({ url, details: fits(extra) ? extra : null });
        } catch {
          setPreview(null);
        }
      }}
    >
      <div className="grid min-w-0 gap-3">
        <label className="grid min-w-0 gap-1 font-medium">
          {m.subject_citation_location({}, o)}
          <Input
            dir="auto"
            autoComplete="off"
            placeholder={m.subject_citation_example({}, o)}
            value={location}
            maxLength={inputLimit}
            aria-invalid={invalid}
            aria-describedby={invalid ? id : undefined}
            onChange={(event) => {
              edit.current++;
              setLocation(event.currentTarget.value);
              if (!pending.current) setStatus('idle');
            }}
          />
        </label>
        {invalid ? (
          <p role="alert" id={id}>
            {m.subject_citation_limit({ limit: String(locationLimit) }, o)}
          </p>
        ) : available ? (
          <>
            {shortened && <p role="status">{m.subject_citation_short({}, o)}</p>}
            <Textarea
              readOnly
              dir="auto"
              spellCheck={false}
              aria-label={m.subject_citation_preview({}, o)}
              className="max-h-[16lh] wrap-anywhere"
              value={text}
              onFocus={(event) => event.currentTarget.select()}
              onClick={(event) => event.currentTarget.select()}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <Button type="button" className="ui-control" aria-disabled={status === 'pending'} onClick={copy}>
                {m.subject_citation_copy({}, o)}
              </Button>
              <span role="status" className="text-muted-foreground">
                {status === 'copied' && m.subject_citation_copied({}, o)}
                {status === 'manual' && m.following_reading_copy_failed({}, o)}
              </span>
            </div>
          </>
        ) : preview !== undefined ? (
          <p role="alert">{m.subject_citation_unavailable({}, o)}</p>
        ) : null}
      </div>
    </NativeDisclosure>
  );
}
