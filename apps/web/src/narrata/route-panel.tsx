import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useRouter } from '@tanstack/react-router';
import { ReadingLink } from '../books/reader/reading-link';
import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BrowserSession, useReading } from './browser-session';
import { StoryAccountActions } from './account-actions';
import { StoryRoute, type StoryNode } from './contents/route';
import { ReaderFailure, type ReaderScope } from './contract';
import { OtherEdition, Recovery } from './feedback';
import { useContentsView } from './contents/tabs';
import { VisitList } from './visit-list';
import { narrataReaderCopy } from './reader-copy';
import { localRoute } from './route-model';
import type { GamebookSession, Reading } from './session';

type PanelProps = ReaderScope & { playHref: string };
export function GamebookRoutePanel({ playHref, ...scope }: PanelProps) {
  return (
    <BrowserSession scope={scope} contents>
      {(session) => <ContentsRoute session={session} playHref={playHref} />}
    </BrowserSession>
  );
}

export function ContentsRoute({ session, playHref }: { session: GamebookSession; playHref: string }) {
  const { reading, busy, refresh, unavailableStep } = useReading(session);
  const router = useRouter();
  const enter = () => void router.navigate({ href: playHref });
  const play = useRef<HTMLAnchorElement>(null);
  const copy = narrataReaderCopy(session.scope.locale);
  const navigation = useContentsView(!!reading?.timeline.page.count || !!reading?.timeline.page.markers?.length);
  if (navigation?.view === 'chapters') return null;
  const revisit = async (step: number) => {
    if (await session.revisit(step)) enter();
  };
  const actions = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <ReadingLink ref={play} href={playHref} className={cn(buttonVariants(), 'ui-control h-auto whitespace-normal')}>
        {reading?.timeline.page.count ? copy.resume : copy.start}
        <ArrowRight aria-hidden className="rtl:rotate-180" />
      </ReadingLink>
      <OtherEdition session={session} />
    </div>
  );
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <StoryAccountActions session={session} onClose={() => play.current?.focus()} />
      <Recovery session={session} onSaved={enter} />
      {reading && !reading.timeline.page.writable && reading.timeline.page.count > 0 && (
        <p className="text-sm text-muted-foreground">{copy.readOnly}</p>
      )}
      {reading && navigation?.view === 'visits' ? (
        <>
          <p className="text-sm text-muted-foreground">{copy.keep}</p>
          <VisitList
            session={session}
            reading={reading}
            disabled={!!busy || !!refresh}
            revisit={revisit}
            map={navigation.map}
          />
        </>
      ) : reading ? (
        <ReadingRoute
          session={session}
          reading={reading}
          busy={!!busy || !!refresh}
          actions={actions}
          center={navigation?.center}
          reset={() => navigation?.map()}
          onRevisit={revisit}
        />
      ) : (
        !busy && !unavailableStep && actions
      )}
    </div>
  );
}

type Props = {
  session: GamebookSession;
  reading: Reading;
  busy: boolean;
  actions?: ReactNode;
  center?: number | undefined;
  reset?: () => void;
  onRevisit: (step: number) => void;
};
type Route = Awaited<ReturnType<typeof localRoute>>;
export function ReadingRoute(props: Props) {
  return (
    <CurrentRoute
      key={JSON.stringify([
        props.reading.timeline.page.generation,
        props.reading.timeline.page.epoch,
        props.reading.timeline.page.revision,
        props.reading.preference,
        props.center,
      ])}
      {...props}
    />
  );
}

function CurrentRoute({ session, reading, busy, actions, onRevisit, center, reset }: Props) {
  const { locale } = session.scope;
  const copy = useMemo(() => narrataReaderCopy(locale), [locale]);
  const [route, setRoute] = useState<Route>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [nodes, setNodes] = useState(new Map<string, StoryNode>());
  const [fetching, setFetching] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    setRoute(undefined);
    setFailed(false);
    setRevealed(false);
    setNodes(new Map());
    setFetching(0);
    void localRoute(session.source, reading, copy, center).then(
      (data) => {
        if (active) setRoute(data);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      generation.current++;
    };
  }, [session, reading, copy, attempt, center]);

  function expand(id: string) {
    if (!route || (nodes.has(id) && !nodes.get(id)?.retry)) return;
    const request = generation.current;
    setFetching((n) => n + 1);
    void route
      .expand(id)
      .then(
        (node) => {
          if (generation.current === request) setNodes((previous) => new Map(previous).set(id, node));
        },
        (error: unknown) => {
          if (generation.current !== request) return;
          const node: StoryNode =
            error instanceof ReaderFailure && error.kind === 'denied'
              ? { id, title: copy.unavailableChapter, choices: [] }
              : { id, title: copy.unavailable, retry: copy.retry, choices: [] };
          setNodes((previous) => new Map(previous).set(id, node));
        },
      )
      .finally(() => {
        if (generation.current === request) setFetching((n) => n - 1);
      });
  }
  function reveal(value: boolean) {
    setRevealed(value);
    if (!value) {
      generation.current++;
      route?.hide();
      setFetching(0);
      setNodes(new Map());
      return;
    }
    // Only the visible pair at the current visit is prefetched. Every deeper branch requires intent.
    const visible = route?.steps.at(-1)?.choices.slice(0, 2) ?? [];
    for (const id of new Set(visible.map((o) => o.target))) if (id) expand(id);
  }
  const controls =
    center !== undefined && center !== reading.step ? (
      <div className="grid w-full min-w-0 gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <span className="font-medium">
            {copy.visit} {center + 1}
          </span>
          <Button type="button" variant="outline" className="ui-control" onClick={reset}>
            {copy.currentRoute}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{copy.previewRoute}</p>
      </div>
    ) : (
      actions
    );
  if (!route)
    return (
      <div className="grid justify-items-start gap-2">
        {controls}
        {failed ? (
          <div role="alert">
            {copy.failed}
            <Button type="button" variant="link" className="ui-control" onClick={() => setAttempt((i) => i + 1)}>
              {copy.retry}
            </Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {copy.loading}
          </p>
        )}
      </div>
    );
  return (
    <StoryRoute
      locale={locale}
      steps={route.steps}
      currentStep={reading.step}
      center={center}
      canRevisit={reading.timeline.page.writable}
      busy={busy || fetching > 0}
      revealed={revealed}
      revealedNodes={nodes}
      onExpand={expand}
      onReveal={reveal}
      onRevisit={onRevisit}
      actions={controls}
    />
  );
}
