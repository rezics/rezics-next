import type { ZoneLanguage } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import * as v from 'valibot';
import {
  bodySearch,
  exactChapter,
  hostedBookHref,
  hostedBookVisitSchema,
  parseCanonicalChapterHref,
} from '../books/reader/address';
import { hostedId } from '../books/reader/native-api';
import { m } from '../paraglide/messages.js';
import { parseSearch } from '../router-search';

type ChapterProps = {
  locale: ZoneLanguage;
  workId: string | undefined;
  catalogueId: string | undefined;
  chapterId: string | undefined;
  disabled: boolean;
  onSelect: (target: { catalogueId: string; chapterId: string } | null) => void;
};

function chapterTarget(value: string, workId: string) {
  if (value.length > 131072) return;
  const origin = window.location.origin;
  const href = value.startsWith(origin + '/') ? value.slice(origin.length) : value;
  const path = /^\/([^/]+)\/books\/([^/]+)\/read(\?[^#]+)$/.exec(href);
  if (!path?.[3]) return;
  const visit = v.safeParse(hostedBookVisitSchema, {
    locale: path[1],
    catalogueId: path[2],
    search: parseSearch(path[3]),
  });
  if (!visit.success) return;
  const { locale, catalogueId, search } = visit.output;
  const chapter = exactChapter(search);
  if (!chapter || (search.subject && search.subject !== workId)) return;
  if ((search.catalogueReturn && !search.subject) || (search.catalogueCursor && !search.catalogueReturn)) return;

  // Round-trip both reader orders so unknown, repeated or normalized operands cannot slip through.
  const { release, occurrence, bodyLanguage, language, preferred, returnParent, returnCursor } = search;
  const { subject, workReturn, catalogueReturn, catalogueCursor } = search;
  const navigation = { returnParent, returnCursor, subject, workReturn, catalogueReturn, catalogueCursor };
  const reader = hostedBookHref(catalogueId, locale, {
    release,
    occurrence,
    bodyLanguage,
    ...bodySearch(chapter.selection.body),
    language,
    preferred,
    view: 'chapter',
    ...navigation,
  });
  const exact = hostedBookHref(catalogueId, locale, { ...chapter.search, language, preferred, ...navigation });
  if (href !== reader && href !== exact) return;
  const parsed = parseCanonicalChapterHref(hostedBookHref(catalogueId, locale, chapter.search));
  if (parsed) return { catalogueId: parsed.input.catalogueId, chapterId: parsed.selection.occurrenceId };
}

export function BookEditorialChapter(props: ChapterProps) {
  return <ChapterField key={props.workId} {...props} />;
}

function ChapterField({ locale, workId, catalogueId, chapterId, disabled, onSelect }: ChapterProps) {
  const options = { locale };
  const id = useId();
  const [link, setLink] = useState('');
  const validWork = v.is(hostedId, workId);
  const target = validWork && link ? chapterTarget(link, workId) : undefined;
  const invalid = !!link && !target;
  const canClear = !!(catalogueId || chapterId);

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{m.bd_guide_link({}, options)}</FieldLabel>
      <Input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled || !validWork}
        value={link}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-hint ${id}-error` : `${id}-hint`}
        onChange={(event) => setLink(event.target.value)}
      />
      <FieldDescription id={`${id}-hint`}>
        {validWork ? m.bd_guide_hint({}, options) : m.bd_guide_work({}, options)}
      </FieldDescription>
      {invalid && <FieldError id={`${id}-error`}>{m.bd_guide_invalid({}, options)}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={disabled || !target}
          onClick={() => {
            if (disabled || !target) return;
            onSelect(target);
            setLink('');
          }}
        >
          {m.bd_guide_apply({}, options)}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !canClear}
          onClick={() => {
            if (disabled || !canClear) return;
            onSelect(null);
            setLink('');
          }}
        >
          {m.bd_guide_clear({}, options)}
        </Button>
      </div>
    </Field>
  );
}
