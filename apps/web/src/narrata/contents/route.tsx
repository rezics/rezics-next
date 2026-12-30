import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Switch } from '@rezics/ui/shadcn/switch';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, CornerUpLeft, GitFork, GitMerge } from 'lucide-react';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ContentsDisclosure, contentsPreviewSize } from '../../books/reader/contents-disclosure';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime';
import { contentsCopy } from './copy';

type Choice = { id: string; label: string; taken?: boolean; target?: string; disabled?: boolean };
export type StoryNode = {
  id: string;
  title: string;
  choices: readonly Choice[];
  href?: string;
  ending?: boolean;
  retry?: string;
};
export type StoryStep = StoryNode & { step: number };
export type StoryRouteProps = {
  locale: Locale;
  currentStep: number;
  center?: number | undefined;
  steps: readonly StoryStep[];
  revealedNodes: ReadonlyMap<string, StoryNode>;
  onRevisit: (step: number) => void;
  onExpand: (id: string) => void;
  revealed: boolean;
  onReveal: (value: boolean) => void;
  busy: boolean;
  canRevisit?: boolean;
  actions?: ReactNode;
};

type RouteView = StoryRouteProps & {
  copy: ReturnType<typeof contentsCopy>;
  trail: readonly string[];
  explore: (id: string) => void;
};

const card =
  'flex min-h-13 w-full min-w-0 max-w-60 items-center justify-center gap-2 rounded-xl border px-2 py-2 text-center text-sm wrap-anywhere';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const lane = (size: number, index: number) => (size === 1 ? 50 : index === 0 ? 25 : 75);

// Each occurrence on the checked path has its own identity even when a choice returns to the same passage.
function Visit({ visit, view }: { visit: StoryStep; view: RouteView }) {
  const { copy, currentStep, busy, onRevisit } = view;
  const current = currentStep === visit.step;
  const centered = !current && visit.step === view.center;
  const locked = !current && (view.canRevisit === false || !visit.href);
  const label = current ? copy.current : locked ? copy.locked : copy.revisit;
  return (
    <button
      type="button"
      className={cn(
        card,
        focus,
        '@container/visit gap-1.5 border-teal-700/40 font-medium enabled:hover:bg-teal-700/10 dark:border-teal-300/40',
        busy && 'opacity-60',
        !visit.href && 'border-dashed text-muted-foreground',
        centered && 'border-teal-700 bg-teal-50 dark:border-teal-300 dark:bg-teal-950',
        current &&
          'border-teal-700 bg-teal-50 font-semibold text-teal-900 dark:border-teal-300 dark:bg-teal-950 dark:text-teal-100',
      )}
      aria-current={current ? 'step' : undefined}
      aria-label={[
        copy.visit + ' ' + (visit.step + 1),
        visit.title,
        label,
        centered && copy.viewing,
        visit.ending && copy.ending,
      ]
        .filter(Boolean)
        .join(' · ')}
      title={label}
      disabled={busy || locked}
      onClick={() => onRevisit(visit.step)}
    >
      <span className="flex min-w-0 items-center justify-center gap-1.5 @max-[10rem]/visit:flex-wrap">
        <span className="shrink-0 text-xs text-teal-700 tabular-nums whitespace-nowrap dark:text-teal-300">
          {String(visit.step + 1).padStart(2, '0')}
        </span>
        <bdi className="min-w-0 @max-[10rem]/visit:order-last @max-[10rem]/visit:basis-full">{visit.title}</bdi>
        {current || centered ? (
          <span className="shrink-0 rounded-md bg-teal-700 px-1.5 py-0.5 text-xs font-medium text-white">
            {centered ? copy.viewing : visit.ending ? copy.ending : copy.current}
          </span>
        ) : (
          <Check aria-hidden className="size-4 shrink-0 text-teal-700 dark:text-teal-300" />
        )}
      </span>
    </button>
  );
}

function Preview({ node, view, root }: { node: StoryNode; view: RouteView; root?: boolean }) {
  const { copy, steps, trail } = view;
  const loop = !root && trail.includes(node.id);
  const rejoin = !root && steps.some(({ id }) => id === node.id);
  const detail = loop ? copy.loop : rejoin ? copy.rejoin : node.ending ? copy.ending : null;
  const label = (
    <span className="grid min-w-0 gap-1">
      <bdi className="font-medium">{node.title}</bdi>
      {detail && (
        <span className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
          {loop ? (
            <CornerUpLeft aria-hidden className="size-3" />
          ) : (
            rejoin && <GitMerge aria-hidden className="size-3" />
          )}
          {detail}
        </span>
      )}
    </span>
  );
  return (
    <div className={cn(card, '@container/card gap-0 p-0')}>
      <div className="flex w-full min-w-0 flex-wrap items-center justify-center @max-[10rem]/card:flex-col">
        {node.href ? (
          <a
            href={node.href}
            target="_blank"
            rel="noopener"
            title={copy.preview}
            aria-description={m.revision_history_new_tab({}, { locale: view.locale })}
            className={cn(
              focus,
              'flex min-h-12 min-w-0 flex-1 items-center justify-center gap-1 self-stretch rounded-xl px-2 py-1.5 hover:bg-muted',
            )}
          >
            {label}
            <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="sr-only">{copy.preview}</span>
          </a>
        ) : (
          <div className="grid min-w-0 flex-1 gap-1 px-2 py-1.5">
            {label}
            {node.title !== copy.unavailable && (
              <span className="text-xs text-muted-foreground">{copy.unavailable}</span>
            )}
          </div>
        )}
        {!root && !loop && node.choices.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target rounded-none rounded-e-xl border-0 border-s border-border text-muted-foreground @max-[10rem]/card:w-full @max-[10rem]/card:gap-1 @max-[10rem]/card:rounded-t-none @max-[10rem]/card:rounded-b-xl @max-[10rem]/card:border-t @max-[10rem]/card:border-s-0"
            title={copy.explore}
            aria-label={copy.explore + ' · ' + node.title}
            disabled={view.busy}
            onClick={() => view.explore(node.id)}
          >
            <GitFork aria-hidden className="rotate-180" />
            <span className="text-xs @min-[10rem]/card:hidden">{copy.branches}</span>
          </Button>
        )}
      </div>
    </div>
  );
}

function Destination({ choice, view, past }: { choice: Choice; view: RouteView; past: boolean }) {
  const { copy, revealed, revealedNodes, onExpand, busy } = view;
  const target = choice.target;
  const node = revealed && target ? revealedNodes.get(target) : undefined;
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!node || busy || !slot.current?.matches(':focus')) return;
    slot.current.querySelector<HTMLElement>('a,button')?.focus();
  }, [node, busy]);
  if (revealed && target) {
    return (
      <div
        ref={slot}
        tabIndex={-1}
        className="grid w-full min-w-0 grid-cols-1 justify-items-center gap-1 rounded-xl focus-visible:outline-ring"
      >
        {choice.disabled && <span className="text-xs text-muted-foreground">{copy.disabled}</span>}
        {node?.retry && (
          <span role="status" className="text-center text-xs text-muted-foreground">
            {node.title}
          </span>
        )}
        {node && !node.retry ? (
          <Preview node={node} view={view} />
        ) : (
          <Button
            type="button"
            variant="outline"
            className={cn(card, 'h-auto whitespace-normal')}
            disabled={busy}
            aria-label={(node?.retry ?? copy.reveal) + ' · ' + choice.label}
            onClick={(event) => {
              if (event.detail === 0) slot.current?.focus({ preventScroll: true });
              onExpand(target);
            }}
          >
            {node?.retry ?? copy.reveal}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className={cn(card, 'border-dashed border-muted-foreground/50 bg-muted/40 text-muted-foreground')}>
      {choice.disabled ? copy.disabled : revealed ? copy.ending : past ? copy.unchosen : copy.unknown}
    </div>
  );
}

// Draw only the joins disclosed for this row. Node heights, translated labels and focus targets stay in normal flow.
function wire(from: number, to: number, taken: boolean) {
  const direction = Math.sign(to - from);
  return (
    <path
      d={
        from === to
          ? `M${from},0 V28`
          : `M${from},0 V6 Q${from},14 ${from + direction * 3},14 H${to - direction * 3} Q${to},14 ${to},22 V28`
      }
      fill="none"
      stroke="currentColor"
      strokeWidth={taken ? 2 : 1.5}
      strokeDasharray={taken ? undefined : '4 3'}
      vectorEffect="non-scaling-stroke"
      className={taken ? 'text-teal-700 dark:text-teal-300' : 'text-muted-foreground/60'}
    />
  );
}

function branches(node: StoryNode, next: StoryStep | undefined) {
  // A multi-select answer moves to one exact visit. A return can also advance without any option.
  const taken = next && {
    id: '',
    label: node.choices
      .filter((choice) => choice.taken)
      .map((choice) => choice.label)
      .join(' · '),
  };
  const others = node.choices.filter((choice) => !next || !choice.taken);
  const main = others.slice(0, taken ? 1 : 2);
  if (taken) main.splice(node.choices[0]?.taken ? 0 : 1, 0, taken);
  const extra = others.slice(taken ? 1 : 2);
  const position = lane(main.length, taken ? main.indexOf(taken) : 0);
  return { main, extra, taken, position, next };
}

function EdgeLabel({ choice, taken }: { choice: Choice; taken: boolean }) {
  return (
    <div
      className={cn(
        'relative flex w-full min-w-0 items-center justify-center px-1 pb-2 text-center text-xs wrap-anywhere',
        taken ? 'font-medium text-teal-800 dark:text-teal-200' : 'text-muted-foreground',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-0',
          taken
            ? 'border-s-2 border-teal-700 dark:border-teal-300'
            : 'border-s border-dashed border-muted-foreground/60',
        )}
      />
      {choice.label && <bdi className="relative bg-background px-2 py-1">{choice.label}</bdi>}
    </div>
  );
}

function MoreChoices({
  choices,
  view,
  from,
  continues,
}: {
  choices: readonly Choice[];
  view: RouteView;
  from: number | undefined;
  continues: boolean;
}) {
  const [limit, setLimit] = useState(0);
  const list = useId();
  return (
    <div className="relative grid w-full">
      {from && continues && (
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full rtl:-scale-x-100"
          viewBox="0 0 100 28"
          preserveAspectRatio="none"
        >
          {wire(from, from, true)}
        </svg>
      )}
      <details
        onToggle={(event) => setLimit(event.currentTarget.open ? contentsPreviewSize : 0)}
        className={cn(
          'group w-full min-w-0 px-1',
          from && 'max-w-[50%]',
          from && (from === 25 ? 'justify-self-end' : 'justify-self-start'),
        )}
      >
        <NativeDisclosureSummary
          className={cn(
            focus,
            'flex min-h-11 items-center justify-center gap-1 text-center text-xs text-muted-foreground hover:text-foreground',
          )}
        >
          {view.copy.more} ({choices.length}){' '}
          <ChevronDown aria-hidden className="size-4 shrink-0 group-open:rotate-180" />
        </NativeDisclosureSummary>
        <ul id={list} className="grid justify-items-center gap-2">
          {choices.slice(0, limit).map((choice) => (
            <li key={choice.id} className="grid w-full justify-items-center gap-1 text-center text-xs wrap-anywhere">
              <bdi className="text-muted-foreground">{choice.label}</bdi>
              <Destination choice={choice} view={view} past={!!from} />
            </li>
          ))}
        </ul>
        {limit > 0 && (
          <ContentsDisclosure
            locale={view.locale}
            controls={list}
            onMore={limit < choices.length ? () => setLimit(limit + contentsPreviewSize) : undefined}
            onLess={limit > contentsPreviewSize ? () => setLimit(contentsPreviewSize) : undefined}
          />
        )}
      </details>
    </div>
  );
}

function Diagram({
  view,
  nodes,
  branch,
}: {
  view: RouteView;
  nodes: readonly StoryStep[];
  branch: StoryNode | undefined;
}) {
  const { revealed, revealedNodes } = view;
  const root = nodes[0];
  const route = branch ? [branches(branch, undefined)] : nodes.map((node, i) => branches(node, nodes[i + 1]));
  if (!root) return null;
  return (
    <div className="mx-auto grid w-full max-w-[34rem] grid-cols-1 justify-items-center px-1 py-4">
      {branch ? <Preview root node={branch} view={view} /> : <Visit visit={root} view={view} />}
      {route.map(({ main, extra, taken, position, next }, index) => {
        if (!main.length) return null;
        const previous = route[index - 1];
        const from = previous?.position ?? 50;
        const other = previous?.main.find((choice) => choice !== previous.taken);
        const sibling = revealed && other?.target ? revealedNodes.get(other.target) : undefined;
        const join =
          next &&
          main.length === 1 &&
          !previous?.extra.length &&
          sibling?.choices.find(({ target }) => target === next.id);
        return (
          <Fragment key={branch ? branch.id : nodes[index]!.step}>
            {join && taken && (
              <div className="grid w-full grid-cols-2">
                {(from === 25 ? [taken, join] : [join, taken]).map((choice, i) => (
                  <EdgeLabel key={i} choice={choice} taken={choice === taken} />
                ))}
              </div>
            )}
            <svg
              aria-hidden
              className="h-7 w-full overflow-visible rtl:-scale-x-100"
              viewBox="0 0 100 28"
              preserveAspectRatio="none"
            >
              {join && wire(100 - from, 50, false)}
              {main.map(
                (choice, i) =>
                  choice !== taken && <Fragment key={choice.id}>{wire(from, lane(main.length, i), false)}</Fragment>,
              )}
              {taken && wire(from, position, true)}
            </svg>
            <div
              className={cn(
                'grid w-full grid-rows-[auto_auto] items-stretch justify-items-center',
                main.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
              )}
            >
              {main.map((choice) => (
                <div
                  key={choice.id}
                  className="row-span-2 grid w-full min-w-0 grid-cols-1 grid-rows-subgrid justify-items-center"
                  role="group"
                  aria-label={choice.label || undefined}
                >
                  {!join && <EdgeLabel choice={choice} taken={choice === taken} />}
                  <div className="row-start-2 flex min-w-0 w-full justify-center px-1">
                    {choice === taken && next ? (
                      <Visit visit={next} view={view} />
                    ) : (
                      <Destination choice={choice} view={view} past={!!next} />
                    )}
                  </div>
                </div>
              ))}
            </div>
            {extra.length > 0 && (
              <MoreChoices
                choices={extra}
                view={view}
                from={next ? position : undefined}
                continues={!!route[index + 1]?.main.length}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export function StoryRoute(props: StoryRouteProps) {
  const { locale, actions, steps, revealed, onReveal } = props;
  const copy = contentsCopy(locale);
  const id = useId();
  const [earlier, setEarlier] = useState(false);
  const [trail, setTrail] = useState<string[]>([]);
  const diagram = useRef<HTMLDivElement>(null);
  const move = (path: string[]) => {
    // Bound exploratory navigation even if a publication loops indefinitely.
    setTrail(path.slice(-8));
    diagram.current?.focus();
  };
  const focus = trail.at(-1);
  const branch = revealed && focus ? props.revealedNodes.get(focus) : undefined;
  const view = { ...props, copy, trail, explore: (target: string) => move([...trail, target]) };
  return (
    <section data-slot="story-route" aria-label={copy.route} className="grid min-w-0 grid-cols-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {actions}
        <div className="ms-auto flex min-h-11 items-center gap-2 pe-2 text-sm text-muted-foreground max-[360px]:gap-1 max-[360px]:text-xs">
          <label className="cursor-pointer" htmlFor={id} id={id + '-label'}>
            {copy.show}
          </label>
          <Switch
            id={id}
            aria-labelledby={id + '-label'}
            checked={revealed}
            onCheckedChange={(enabled) => {
              setTrail([]);
              onReveal(enabled);
            }}
          />
        </div>
      </div>
      {revealed && (
        <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
            {copy.preview}
          </span>
          <span className="flex items-center gap-1">
            <GitFork aria-hidden className="size-3.5 shrink-0 rotate-180" />
            {copy.explore}
          </span>
        </p>
      )}
      <div
        ref={diagram}
        tabIndex={-1}
        role="group"
        aria-label={branch?.title ?? copy.route}
        className="min-w-0 scroll-mt-24 rounded-xl focus-visible:outline-ring"
        aria-busy={props.busy}
      >
        {branch ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" className="ui-control" onClick={() => move(trail.slice(0, -1))}>
              <ArrowLeft aria-hidden />
              {copy.back}
            </Button>
            {trail.length > 1 && (
              <Button variant="ghost" className="ui-control" onClick={() => move([])}>
                {copy.return}
              </Button>
            )}
          </div>
        ) : (
          steps.length > 3 && (
            <div className="flex justify-center">
              <Button
                variant="ghost"
                className="ui-control gap-1 text-muted-foreground"
                aria-expanded={earlier}
                onClick={() => setEarlier(!earlier)}
              >
                <ChevronDown aria-hidden className={earlier ? '' : 'rotate-180'} />
                {earlier ? copy.recent : copy.earlier}
              </Button>
            </div>
          )
        )}
        <Diagram view={view} nodes={earlier ? steps : steps.slice(-3)} branch={branch} />
      </div>
    </section>
  );
}
