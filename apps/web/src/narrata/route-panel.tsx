import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BrowserSession, useReading } from './browser-session';
import { StoryRoute, type StoryNode } from './contents/route';
import type { ReaderScope } from './contract';
import { OtherEdition, Recovery } from './feedback';
import { narrataReaderCopy } from './reader-copy';
import { localRoute } from './route-model';
import type { GamebookSession, Reading } from './session';

type PanelProps = ReaderScope & { playHref: string };
export function GamebookRoutePanel({ playHref, ...scope }: PanelProps) {
  return (
    <BrowserSession scope={scope} allowGuest>
      {(session) => <ContentsRoute session={session} playHref={playHref} />}
    </BrowserSession>
  );
}

export function ContentsRoute({
  session,
  playHref,
  enter = () => window.location.assign(playHref),
}: {
  session: GamebookSession;
  playHref: string;
  enter?: () => void;
}) {
  const { reading, busy, refresh, unavailableStep } = useReading(session);
  const copy = narrataReaderCopy(session.scope.locale);
  const actions = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <a href={playHref} className={cn(buttonVariants(), 'ui-control h-auto whitespace-normal')}>
        {reading?.timeline.page.count ? copy.resume : copy.start}
        <ArrowRight aria-hidden className="rtl:rotate-180" />
      </a>
      <OtherEdition session={session} />
    </div>
  );
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <Recovery session={session} onSaved={enter} />
      {reading && !reading.timeline.page.writable && reading.timeline.page.count > 0 && (
        <p className="text-sm text-muted-foreground">{copy.readOnly}</p>
      )}
      {reading ? (
        <ReadingRoute
          session={session}
          reading={reading}
          busy={!!busy || !!refresh}
          actions={actions}
          onRevisit={async (step) => {
            if (await session.revisit(step)) enter();
          }}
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
  onRevisit: (step: number) => void;
};
type Route = Awaited<ReturnType<typeof localRoute>>;
export function ReadingRoute(props: Props) {
  return (
    <CurrentRoute
      key={JSON.stringify([
        props.reading.timeline.page.generation,
        props.reading.timeline.page.revision,
        props.reading.preference,
      ])}
      {...props}
    />
  );
}

function CurrentRoute({ session, reading, busy, actions, onRevisit }: Props) {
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
    setFailed(false);
    void localRoute(session.source, reading, copy).then(
      (data) => {
        if (active) setRoute(data);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [session, reading, copy, attempt]);

  function expand(id: string) {
    if (!route || nodes.has(id)) return;
    const request = generation.current;
    setFetching((n) => n + 1);
    void route
      .expand(id)
      .then(
        (node) => {
          if (generation.current === request) setNodes((previous) => new Map(previous).set(id, node));
        },
        () => {
          if (generation.current === request)
            setNodes((previous) => new Map(previous).set(id, { id, title: copy.unavailableChapter, choices: [] }));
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
      setFetching(0);
      setNodes(new Map());
      return;
    }
    // Only the visible pair at the current visit is prefetched. Every deeper branch requires intent.
    const visible = route?.steps.at(-1)?.choices.slice(0, 2) ?? [];
    for (const id of new Set(visible.map((o) => o.target))) if (id) expand(id);
  }
  if (!route)
    return (
      <div className="grid justify-items-start gap-2">
        {actions}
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
      canRevisit={reading.timeline.page.writable}
      busy={busy || fetching > 0}
      revealed={revealed}
      revealedNodes={nodes}
      onExpand={expand}
      onReveal={reveal}
      onRevisit={onRevisit}
      actions={actions}
    />
  );
}
