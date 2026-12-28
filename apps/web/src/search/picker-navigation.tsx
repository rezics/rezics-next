import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from './visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from './visited-pages';

export type PickerPosition = { cursor: string | undefined; trail: PageTrail };

/** The compact list is independent of page one. Each navigation asks for only its destination. */
export function PickerNavigation({
  position,
  next,
  section,
  locale,
  busy,
  onChange,
}: {
  position: PickerPosition | undefined;
  next: string | null | undefined;
  section: string;
  locale: string;
  busy: boolean;
  onChange(position: PickerPosition | undefined, trigger: HTMLButtonElement): void;
}) {
  const options = { locale: locale as never };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="ui-touch-target px-0"
        disabled={busy}
        onClick={(event) =>
          onChange(position ? undefined : { cursor: undefined, trail: startTrail(undefined) }, event.currentTarget)
        }
      >
        {position ? m.condition_concept_suggestions({}, options) : m.condition_concept_browse({}, options)}
      </Button>
      {position && (
        <VisitedPageNavigation
          section={section}
          locale={locale}
          current={position.cursor}
          offered={next}
          trail={position.trail}
          busy={busy}
          onSelect={(cursor, move, from) =>
            onChange(
              {
                cursor,
                trail: advanceTrail(position.trail, position.cursor, cursor, move),
              },
              from,
            )
          }
        />
      )}
    </div>
  );
}
