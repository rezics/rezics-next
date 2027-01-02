import { VisitedPageNavigation } from '../../search/visited-page-navigation';

/** Collection pickers keep a single predecessor. The origin and current frontier remain separate commands. */
export function CollectionVisitPages<T extends { cursor: string | undefined; page: number }>({
  section,
  visit,
  previous,
  offered,
  busy,
  restart,
  advance,
  load,
}: {
  section: string;
  visit: T;
  previous: T | null;
  offered: string | null | undefined;
  busy?: boolean;
  restart: (trigger: HTMLButtonElement, keyboard: boolean) => void;
  advance: (visit: T, cursor: string) => T;
  load: (visit: T, trigger: HTMLButtonElement, keyboard: boolean) => void;
}) {
  return (
    <VisitedPageNavigation
      section={section}
      current={visit.cursor}
      offered={offered}
      trail={{ page: visit.page, prior: previous ? [previous.cursor] : [] }}
      busy={!!busy}
      onSelect={(cursor, movement, trigger, keyboard) => {
        if (movement === 'first') return restart(trigger, keyboard);
        const requested = movement === 'next' && cursor ? advance(visit, cursor) : previous;
        if (requested) load(requested, trigger, keyboard);
      }}
    />
  );
}
