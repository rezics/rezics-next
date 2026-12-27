import { QueryClientContext } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ArrowRightIcon,
  BookOpenIcon,
  ChartColumnIcon,
  ChevronDownIcon,
  LayoutGridIcon,
  LibraryIcon,
  ListTreeIcon,
} from 'lucide-react';
import { useContext, useId, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { realmRulesAnchor } from '../realm-destination';
import { realmReadingMeetingAnchor } from '../realm-reading-return';
import { currentPollDirectoryViewer } from './polls-admission';
import { isCatalogueView, realmViewHref, type RealmView } from './views';

export type RealmPageNavigation = {
  view: RealmView;
  path: string;
  current: () => boolean;
  classification: boolean;
  polls: boolean;
  hasCatalogue: boolean;
};

export function RealmPageLink({
  navigation,
  to,
  meetingId,
  rules,
  children,
  className,
  descriptionId,
}: {
  navigation: RealmPageNavigation;
  to: RealmView;
  meetingId?: string;
  rules?: boolean;
  children: ReactNode;
  className?: string;
  descriptionId?: string;
}) {
  const navigate = useNavigate();
  const client = useContext(QueryClientContext);
  const pollViewer = to === 'polls' && navigation.polls ? currentPollDirectoryViewer(client) : undefined;
  if (to === 'classification' && !navigation.classification) return null;
  if (!navigation.hasCatalogue && isCatalogueView(to)) return null;
  if (to === 'polls' && !pollViewer) return null;
  const href =
    to === 'about' && meetingId
      ? `${navigation.path}#${realmReadingMeetingAnchor(meetingId)}`
      : to === 'about' && rules
        ? `${realmViewHref(navigation.path, to)}#${realmRulesAnchor}`
        : realmViewHref(navigation.path, to);
  function guard(event: MouseEvent<HTMLAnchorElement>) {
    if (!navigation.current() || (pollViewer && !currentPollDirectoryViewer(client, pollViewer)))
      event.preventDefault();
  }
  return (
    <a
      href={href}
      aria-describedby={descriptionId}
      aria-current={navigation.view === to ? 'page' : undefined}
      className={cn(
        'min-w-0 max-w-full rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:underline',
        className,
      )}
      onAuxClick={guard}
      onContextMenu={guard}
      onClick={(event) => {
        guard(event);
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
          return;
        event.preventDefault();
        void navigate({ href });
      }}
    >
      {children}
    </a>
  );
}

const discussionPages = [
  ['categories', LayoutGridIcon, () => m.realm_view_categories()],
  ['classification', ListTreeIcon, () => m.realm_view_classification()],
  ['polls', ChartColumnIcon, () => m.realm_view_polls()],
] as const;
const readingPages = [
  ['catalogue', LibraryIcon, () => m.realm_view_catalogue()],
  ['publications', BookOpenIcon, () => m.realm_view_publications()],
] as const;

function PageLinks({
  navigation,
  reading,
  list = false,
}: {
  navigation: RealmPageNavigation;
  reading: boolean;
  list?: boolean;
}) {
  const pages = reading ? readingPages : discussionPages;
  return pages.map(([to, Icon, label]) => (
    <RealmPageLink
      key={to}
      navigation={navigation}
      to={to}
      className={cn(
        'ui-touch-target inline-flex min-h-10 items-center gap-2 text-sm font-medium',
        list && 'w-full px-2 hover:bg-accent',
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-4 shrink-0 text-muted-foreground',
          !list && navigation.view !== 'home' && 'hidden sm:block',
        )}
      />
      <span className={navigation.view === to ? 'underline decoration-2 underline-offset-4' : undefined}>
        {label()}
      </span>
      {list ? (
        <ArrowRightIcon aria-hidden className="ms-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      ) : null}
    </RealmPageLink>
  ));
}

/** Home places each group with its content. Interior pages keep the other group one menu away. */
export function RealmViewNavigation({ navigation }: { navigation: RealmPageNavigation }) {
  if (!navigation.classification && !navigation.hasCatalogue && !navigation.polls) return null;
  const reading = navigation.hasCatalogue && (navigation.view === 'catalogue' || navigation.view === 'publications');
  const otherGroup = reading ? m.board_threads_heading() : m.rw_realm_public_reading();
  return (
    <nav
      aria-label={m.realm_view_navigation()}
      className="flex min-w-0 flex-wrap items-center gap-x-4 text-foreground sm:gap-x-5"
    >
      <PageLinks navigation={navigation} reading={reading} />
      {navigation.hasCatalogue && navigation.view !== 'home' ? (
        <Menu
          title={otherGroup}
          closeOnNavigation
          navigationAddress={realmViewHref(navigation.path, navigation.view)}
          trigger={
            <Button
              type="button"
              variant="ghost"
              className="ui-control px-1 text-muted-foreground"
            >
              {otherGroup}
              <ChevronDownIcon aria-hidden />
            </Button>
          }
          content={
            <div className="grid min-w-0 gap-1 p-1 [overflow-wrap:anywhere]">
              <PageLinks navigation={navigation} reading={!reading} list />
            </div>
          }
        />
      ) : null}
    </nav>
  );
}

export function RealmReadingLinks({
  navigation,
  headingRef,
  children,
}: {
  navigation: RealmPageNavigation;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) {
  const heading = useId();
  if (!navigation.hasCatalogue) return null;
  return (
    <nav aria-labelledby={heading} className="min-w-0 border-b border-border pb-4">
      <h2
        id={heading}
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] px-2 text-lg font-semibold leading-10 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.rw_realm_public_reading()}
      </h2>
      <div className="grid min-w-0 divide-y divide-border/60">
        {readingPages.map(([to, Icon, label]) => {
          const description = `${heading}-${to}`;
          return (
            <div key={to} className="relative py-2">
              <RealmPageLink
                navigation={navigation}
                to={to}
                descriptionId={description}
                className="flex items-center gap-2 px-2 text-sm font-semibold after:absolute after:inset-0 after:rounded-sm"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span>{label()}</span>
                <ArrowRightIcon aria-hidden className="ms-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </RealmPageLink>
              <p id={description} className="ps-8 pe-2 text-sm leading-relaxed text-muted-foreground">
                {to === 'catalogue' ? m.realm_catalogue_browse() : m.rw_realm_public_selection()}
              </p>
            </div>
          );
        })}
      </div>
      {children}
    </nav>
  );
}
