import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldDescription } from '@rezics/ui/shadcn/field';
import { useQuery } from '@tanstack/react-query';
import { m } from '../../paraglide/messages.js';
import { readChapterKinds } from './chapter-annotation-actions';

export function useChapterKinds() {
  return useQuery({
    queryKey: ['catalogue', 'chapter-kinds'],
    queryFn: ({ signal }) => readChapterKinds({ signal }),
    retry: false,
    gcTime: 0,
  });
}

type Kinds = ReturnType<typeof useChapterKinds>;
export function kindLabel(kinds: Kinds, id: string, locale: string) {
  if (!id) return m.chapter_edit_none({}, { locale: locale as never });
  const kind = kinds.data?.find((choice) => choice.id === id);
  return kind ? pickText(kind.labels, locale).text : m.subject_value_unlabelled({}, { locale: locale as never });
}

export function ChapterKindField(props: {
  locale: string;
  value: string | undefined;
  disabled?: boolean;
  hideLegend?: boolean;
  onChange: (id: string, label: string) => void;
}) {
  const kinds = useChapterKinds();
  const { locale, value, onChange, disabled } = props;
  const o = { locale: locale as never };
  return (
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className={props.hideLegend ? 'sr-only' : 'mb-1 text-sm font-medium'}>
        {m.chapter_edit_kind({}, o)}
      </legend>
      {kinds.isPending ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !kinds.data?.length ? (
        <Button variant="outline" type="button" size="sm" onClick={() => void kinds.refetch()}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          {[...kinds.data.map((kind) => kind.id), ''].map((id) => {
            const label = kindLabel(kinds, id, locale);
            return (
              <Button
                type="button"
                key={id}
                className="ui-touch-target rounded-full"
                variant={value === id ? 'default' : 'outline'}
                size="sm"
                aria-pressed={value === id}
                onClick={() => onChange(id, label)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}
      <FieldDescription>{m.chapter_edit_local({}, o)}</FieldDescription>
    </fieldset>
  );
}

export function chapterSpoilers(locale: string) {
  const o = { locale: locale as never };
  return new Map([
    ['+0', m.release_search_spoilers_0({}, o)],
    ['+1', m.release_search_spoilers_1({}, o)],
    ['+2', m.release_search_spoilers_2({}, o)],
  ]);
}

export function ChapterSpoilerField({
  locale,
  value,
  onChange,
  disabled,
}: {
  locale: string;
  value: string | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="flex flex-wrap gap-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">{m.release_search_spoilers({}, { locale: locale as never })}</legend>
      {Array.from(chapterSpoilers(locale), ([level, name]) => (
        <Button
          key={level}
          type="button"
          className="ui-touch-target"
          variant={level === value ? 'default' : 'outline'}
          aria-pressed={level === value}
          onClick={() => onChange(level)}
        >
          {name}
        </Button>
      ))}
    </fieldset>
  );
}
