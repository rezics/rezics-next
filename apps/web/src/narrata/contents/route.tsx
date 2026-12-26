import { Button } from '@rezics/ui/shadcn/button';
import { Switch } from '@rezics/ui/shadcn/switch';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, CornerUpLeft, GitFork, GitMerge } from 'lucide-react';
import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime';
import { contentsCopy } from './copy';

type Choice = { id: string; label: string; taken?: boolean; target?: string; disabled?: boolean };
export type StoryNode = { id: string; title: string; choices: readonly Choice[]; href?: string; ending?: boolean };
export type StoryStep = StoryNode & { step: number };
export type StoryRouteProps = {
  locale: Locale;
  currentStep: number;
  steps: readonly StoryStep[];
  revealedNodes: ReadonlyMap<string, StoryNode>;
  onRevisit: (step: number) => void;
  onExpand: (id: string) => void;
  revealed: boolean;
  onReveal: (value: boolean) => void;
  busy: boolean;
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
  return (
    <button
      type="button"
      className={cn(
        card,
        focus,
        'border-teal-700/40 font-medium hover:bg-teal-700/10 disabled:opacity-60 dark:border-teal-300/40',
        current &&
          'border-teal-700 bg-teal-50 font-semibold text-teal-900 dark:border-teal-300 dark:bg-teal-950 dark:text-teal-100',
      )}
      aria-current={current ? 'step' : undefined}
      aria-label={[
        copy.visit + ' ' + (visit.step + 1),
        visit.title,
        current ? copy.current : copy.revisit,
        visit.ending && copy.ending,
      ]
        .filter(Boolean)
        .join(' · ')}
      title={current ? copy.current : copy.revisit}
      disabled={busy}
      onClick={() => onRevisit(visit.step)}
    >
      <span className="text-xs text-teal-700 tabular-nums dark:text-teal-300">
        {String(visit.step + 1).padStart(2, '0')}
      </span>
      <bdi className="min-w-0">{visit.title}</bdi>
      {current ? (
        <span className="shrink-0 rounded-md bg-teal-700 px-1.5 py-0.5 text-xs font-medium text-white">
          {visit.ending ? copy.ending : copy.current}
        </span>
      ) : (
        <Check aria-hidden className="size-4 shrink-0 text-teal-700 dark:text-teal-300" />
      )}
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
    <div className={cn(card, 'gap-0 p-0')}>
      {node.href ? (
        <a
          href={node.href}
          target="_blank"
          rel="noopener"
          title={copy.preview}
          aria-description={m.revision_history_new_tab({}, { locale: view.locale })}
          className={cn(
            focus,
            'flex min-h-12 min-w-0 grow items-center justify-center gap-1 self-stretch rounded-xl px-2 py-1.5 hover:bg-muted',
          )}
        >
          {label}
          <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">{copy.preview}</span>
        </a>
      ) : (
        <div className="grid min-w-0 grow gap-1 px-2 py-1.5">
          {label}
          <span className="text-xs text-muted-foreground">{copy.unavailable}</span>
        </div>
      )}
      {!root && !loop && node.choices.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target rounded-none rounded-e-xl border-s"
          title={copy.explore}
          aria-label={copy.explore + ' · ' + node.title}
          disabled={view.busy}
          onClick={() => view.explore(node.id)}
        >
          <GitFork aria-hidden className="rotate-180" />
        </Button>
      )}
    </div>
  );
}

function Destination({ choice, view, past }: { choice: Choice; view: RouteView; past: boolean }) {
  const { copy, revealed, revealedNodes, onExpand, busy } = view;
  const target = choice.target;
  if (revealed && target) {
    const node = revealedNodes.get(target);
    if (node) return <Preview node={node} view={view} />;
    return (
      <Button
        type="button"
        variant="outline"
        className={cn(card, 'h-auto whitespace-normal')}
        disabled={busy}
        aria-label={copy.reveal + ' · ' + choice.label}
        onClick={() => onExpand(target)}
      >
        {copy.reveal}
      </Button>
    );
  }
  return (
    <div className={cn(card, 'border-dashed border-muted-foreground/50 bg-muted/40 text-muted-foreground')}>
      {choice.disabled ? copy.disabled : past ? copy.unchosen : copy.unknown}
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
  const chosen = next && node.choices.find((choice) => choice.taken);
  const others = node.choices.filter((choice) => choice !== chosen);
  // A missing option label must never make another option appear selected.
  const taken: Choice | undefined = next && (chosen || { id: '', label: '' });
  const first = others[0];
  const main = taken
    ? !first
      ? [taken]
      : node.choices[0] === chosen
        ? [taken, first]
        : [first, taken]
    : others.slice(0, 2);
  const extra = others.slice(taken ? 1 : 2);
  const selected = taken ? main.indexOf(taken) : 0;
  return { main, extra, taken, position: lane(main.length, selected) };
}

function Diagram({ view, nodes }: { view: RouteView; nodes: readonly StoryStep[] }) {
  const { copy, revealed, revealedNodes, trail } = view;
  const branch = revealed && trail.length ? revealedNodes.get(trail.at(-1)!) : undefined;
  const root = nodes[0];
  const route = branch ? [branch] : nodes;
  if (!root) return null;
  return (
    <div className="mx-auto grid w-full max-w-[34rem] grid-cols-1 justify-items-center px-1 py-4">
      {branch ? <Preview root node={branch} view={view} /> : <Visit visit={root} view={view} />}
      {route.map((node, index) => {
        const next = branch ? undefined : nodes[index + 1];
        const { main, extra, taken } = branches(node, next);
        if (!main.length) return null;
        const parent = nodes[index - 1];
        const previous = parent && branches(parent, nodes[index]);
        const from = previous?.position ?? 50;
        const other = previous?.main.find((choice) => choice !== previous.taken);
        const sibling = revealed && other?.target ? revealedNodes.get(other.target) : undefined;
        const joins = next && sibling?.choices.some(({ target }) => target === next.id);
        return (
          <Fragment key={branch ? branch.id : nodes[index]!.step}>
            <svg aria-hidden className="h-7 w-full overflow-visible" viewBox="0 0 100 28" preserveAspectRatio="none">
              {joins && wire(100 - from, lane(main.length, main.indexOf(taken!)), false)}
              {main.map(
                (choice, i) =>
                  choice !== taken && <Fragment key={choice.id}>{wire(from, lane(main.length, i), false)}</Fragment>,
              )}
              {taken && wire(from, lane(main.length, main.indexOf(taken)), true)}
            </svg>
            <div
              className={cn(
                'grid w-full items-stretch justify-items-center',
                main.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
              )}
            >
              {main.map((choice) => (
                <div
                  key={choice.id}
                  className={cn(
                    'relative flex w-full min-w-0 items-center justify-center px-1 text-center text-xs wrap-anywhere',
                    choice === taken ? 'font-medium text-teal-800 dark:text-teal-200' : 'text-muted-foreground',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'absolute inset-y-0',
                      choice === taken
                        ? 'border-s-2 border-teal-700 dark:border-teal-300'
                        : 'border-s border-dashed border-muted-foreground/60',
                    )}
                  />
                  {choice.label && <bdi className="relative bg-background px-2 py-1">{choice.label}</bdi>}
                </div>
              ))}
              {main.map((choice) => (
                <div key={choice.id} className="flex min-w-0 w-full justify-center px-1 pt-2 relative">
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-0 h-2',
                      choice === taken
                        ? 'border-s-2 border-teal-700 dark:border-teal-300'
                        : 'border-s border-dashed border-muted-foreground/60',
                    )}
                  />
                  {choice === taken && next ? (
                    <Visit visit={next} view={view} />
                  ) : (
                    <Destination choice={choice} view={view} past={!!next} />
                  )}
                </div>
              ))}
            </div>
            {extra.length > 0 && (
              <details
                className={cn(
                  'group grid w-full min-w-0 px-1',
                  next && 'max-w-[50%]',
                  next && (main[0] === taken ? 'justify-self-end' : 'justify-self-start'),
                )}
              >
                <summary
                  className={cn(
                    focus,
                    'flex min-h-11 cursor-pointer items-center justify-center gap-1 text-center text-xs text-muted-foreground hover:text-foreground',
                  )}
                >
                  {copy.more} ({extra.length}){' '}
                  <ChevronDown aria-hidden className="size-4 shrink-0 group-open:rotate-180" />
                </summary>
                <ul className="grid justify-items-center gap-2">
                  {extra.map((choice) => (
                    <li
                      key={choice.id}
                      className="grid w-full justify-items-center gap-1 text-center text-xs wrap-anywhere"
                    >
                      <bdi className="text-muted-foreground">{choice.label}</bdi>
                      <Destination choice={choice} view={view} past={!!next} />
                    </li>
                  ))}
                </ul>
              </details>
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
  const exploring = revealed && !!trail.length && props.revealedNodes.has(trail.at(-1)!);
  const view = { ...props, copy, trail, explore: (target: string) => move([...trail, target]) };
  return (
    <section data-slot="story-route" aria-label={copy.route} className="grid min-w-0 grid-cols-1">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {actions}
        <div className="ms-auto flex min-h-11 items-center gap-2 pe-2 text-sm text-muted-foreground">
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
      <div ref={diagram} tabIndex={-1} className="min-w-0 scroll-mt-24 outline-none" aria-busy={props.busy}>
        {exploring ? (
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
        <Diagram view={view} nodes={earlier ? steps : steps.slice(-3)} />
      </div>
    </section>
  );
}
