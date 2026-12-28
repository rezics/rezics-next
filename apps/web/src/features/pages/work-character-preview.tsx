import { Cover } from '@rezics/ui/cover';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../../media/cover-src';
import { coverSubject } from '../../media/summary';
import { relationTargetHref } from './edition-work';
import type { Item, RowValue } from './overview-context';
import { SpoilerBlur } from './values';
import { characterHints } from './work-character-names';

function roleOf(item: Item) {
  return item.qualified?.find((note) => note.property === 'wdt:P3831' && note.subject?.label);
}

function Appearance({ item, value, hint }: { item: Item; value: RowValue; hint: string | undefined }) {
  const title = item.label.text || value.unlabelled;
  const portrait = item.summary?.cover;
  const role = roleOf(item);
  const Link = value.link;
  return (
    <div className="relative flex min-w-0 items-center gap-2 @md:gap-3">
      {portrait && (
        <Cover
          subject={coverSubject(item.id, title, item.summary, item.type)}
          cover={portrait}
          src={coverSrc}
          size="sm"
          maxBlockSize={64}
          ratio="1:1"
          decorative
          labels={value.labels.cover}
          suitability={value.reader.suitability}
          className="@max-md:max-w-13 data-[state=placeholder]:hidden data-[state=withheld]:z-10"
        />
      )}
      <div className="flex min-h-11 min-w-0 flex-col justify-center gap-0.5 wrap-anywhere">
        <Link
          href={relationTargetHref({ id: item.id, label: title }, value.locale, value.context)}
          className="font-medium text-balance underline-offset-4 after:absolute after:inset-0 after:z-[2] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <bdi lang={item.label.lang}>{title}</bdi>
          {hint && (
            <bdi lang={item.summary?.description?.language} className="block text-sm font-normal text-muted-foreground">
              {hint}
            </bdi>
          )}
        </Link>
        {role && (
          <bdi lang={role.language} className="text-sm text-muted-foreground">
            {role.subject?.label}
          </bdi>
        )}
      </div>
    </div>
  );
}

/** Keep the directory's disclosed occurrence order. Concealed rows do not contribute a visible name or role. */
export function CharacterPreviewRows({ items, value }: { items: Item[]; value: RowValue }) {
  const visible = items.filter((item) => !item.gated);
  const hintFor = characterHints(visible);
  const hasHints = visible.some(hintFor);
  const namesOnly = !hasHints && items.every((item) => !item.gated && !item.summary?.cover && !roleOf(item));
  return (
    <ul
      role="list"
      className={cn(
        'min-w-0',
        namesOnly
          ? [
              'grid grid-cols-2 gap-x-4 gap-y-1 @2xl:flex @2xl:flex-wrap @2xl:gap-x-8',
              items.length !== 4 && '@xs:grid-cols-3',
            ]
          : [
              'grid gap-x-4 gap-y-3 @2xl:gap-x-8',
              hasHints ? '@lg:grid-cols-2' : '@xs:grid-cols-2',
              items.length === 4 ? '@4xl:grid-cols-4' : '@2xl:grid-cols-3',
            ],
      )}
    >
      {items.map((item, index) => {
        const entry = <Appearance item={item} value={value} hint={item.gated ? undefined : hintFor(item)} />;
        return (
          <li key={item.statement ?? index} className="min-w-0 self-center">
            {item.gated ? (
              <SpoilerBlur
                defer
                label={value.spoilerShow}
                hideLabel={value.labels.spoilerHide}
                resetKey={JSON.stringify([value.reader, value.locale, value.context?.id, item])}
              >
                {entry}
              </SpoilerBlur>
            ) : (
              entry
            )}
          </li>
        );
      })}
    </ul>
  );
}
