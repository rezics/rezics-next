import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, ChefHat } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { searchSessionOwner } from '../../search/search-session-owner';
import { readSteps, type Method, type ReadMethod } from '../pages/recipe-publication/guide';
import { rememberStep, savedStep } from './recipe-guide';

type Props = {
  method: Method;
  read?: ReadMethod | undefined;
  // null is a deliberate restart for this visit. Only an untouched visit can use the stored place.
  position: string | null | undefined;
  move: (locator: string | undefined) => void;
  title: string;
  invalid: boolean;
  children: () => ReactNode;
};

export function RecipeCookMode({ method, read, position, move, title, invalid, children }: Props) {
  const { locale } = method;
  const o = { locale: locale as never };
  const owner = searchSessionOwner(useSession());
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const query = useQuery({
    queryKey: ['recipe-steps', method.recipe, method.revision, method.candidate, method.digest, locale],
    queryFn: ({ signal }) => readSteps(method, signal, read),
    enabled: open,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  useLayoutEffect(() => {
    try {
      setMark(owner ? savedStep(owner, method) : undefined);
    } catch {
      setFailed(true);
    }
  }, [owner, method]);
  const steps = query.data ?? [];
  const marked = steps.findIndex((step) => step.locator === mark);
  const stale = mark === null || (!!mark && !!steps.length && marked < 0);
  const index = Math.max(
    0,
    position ? steps.findIndex((step) => step.locator === position) : position === null ? 0 : marked,
  );
  const step = steps[index];
  function save(locator?: string) {
    if (!owner) return;
    try {
      if (step) move(step.locator);
      rememberStep(owner, method, locator);
      setMark(locator);
    } catch {
      setFailed(true);
    }
  }
  function choose(next: number) {
    const target = steps[next];
    if (!target) return;
    move(target.locator);
    if (indexOpen) toggle.current?.focus();
    setIndexOpen(false);
    scroll.current?.scrollTo(0, 0);
  }
  function pause(next: boolean) {
    if (!next && step) move(step.locator);
    setIndexOpen(false);
    setOpen(next);
  }
  const stepTitle = (ordinal: number) => m.recipe_step_title({ number: String(ordinal) }, o);
  return (
    <Dialog open={open} onOpenChange={pause}>
      <DialogTrigger render={<Button type="button" className="min-h-11 w-full sm:w-auto" disabled={invalid} />}>
        <ChefHat aria-hidden />
        {position || (position === undefined && mark && !stale)
          ? m.recipe_guide_resume({}, o)
          : m.recipe_guide_start({}, o)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="grid h-dvh max-h-dvh max-w-full grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none p-0 sm:h-[85dvh] sm:max-w-[min(64rem,95vw)] sm:rounded-3xl"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || indexOpen) return;
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
          event.preventDefault();
          if (!event.repeat) choose(index + (event.key === 'ArrowRight' ? 1 : -1));
        }}
      >
        <div className="flex min-w-0 items-center gap-3 border-b px-5 py-3">
          <DialogTitle className="min-w-0 flex-1 truncate">{title}</DialogTitle>
          <Button type="button" className="min-h-11" variant="outline" onClick={() => pause(false)}>
            {m.recipe_guide_pause({}, o)}
          </Button>
        </div>
        <div ref={scroll} className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4 sm:p-7">
          {!step ? (
            <div role="status" className="space-y-3">
              <p>{query.isPending ? m.recipe_guide_loading({}, o) : m.recipe_guide_unavailable({}, o)}</p>
              {query.isError && (
                <Button type="button" variant="outline" onClick={() => void query.refetch()}>
                  {m.catalogue_create_retry({}, o)}
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-6 wrap-anywhere md:grid-cols-2 md:gap-9">
              <section className="min-w-0 space-y-4 md:sticky md:top-0 md:self-start">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    ref={toggle}
                    className="min-h-11"
                    aria-expanded={indexOpen}
                    onClick={() => setIndexOpen(!indexOpen)}
                  >
                    {m.recipe_guide_all({}, o)}
                  </Button>
                  {owner && !failed && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-pressed={mark === step.locator}
                      onClick={() => save(mark === step.locator ? undefined : step.locator)}
                    >
                      <Bookmark aria-hidden className={mark === step.locator ? 'fill-current' : ''} />
                      {mark === step.locator ? m.recipe_guide_clear({}, o) : m.recipe_guide_save({}, o)}
                    </Button>
                  )}
                </div>
                {indexOpen ? (
                  <ol className="divide-y">
                    {steps.map((item, i) => (
                      <li key={item.locator}>
                        <Button
                          type="button"
                          variant={i === index ? 'secondary' : 'ghost'}
                          aria-current={i === index ? 'step' : undefined}
                          className="h-auto min-h-14 w-full justify-start gap-3 rounded-lg py-3 text-start whitespace-normal"
                          onClick={() => choose(i)}
                        >
                          <span>{item.ordinal}</span>
                          <span lang={item.language} dir="auto">
                            {item.text}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <>
                    <div aria-live="polite" aria-atomic="true" className="space-y-2">
                      <p className="font-semibold tabular-nums">
                        {stepTitle(step.ordinal)} / {steps.length}
                      </p>
                      <p
                        className="text-2xl leading-snug font-medium whitespace-pre-wrap sm:text-3xl"
                        lang={step.language}
                        dir="auto"
                      >
                        {step.text}
                      </p>
                    </div>
                    <p className="text-sm text-muted-foreground">{m.recipe_guide_hint({}, o)}</p>
                    {failed ? (
                      <p role="status">{m.recipe_guide_failed({}, o)}</p>
                    ) : stale ? (
                      <div role="status">
                        <p>{m.recipe_guide_changed({}, o)}</p>
                        <Button type="button" variant="link" className="min-h-11 px-0" onClick={() => save()}>
                          {m.recipe_guide_clear({}, o)}
                        </Button>
                      </div>
                    ) : (
                      marked >= 0 && <p role="status">{m.recipe_guide_saved({ number: String(marked + 1) }, o)}</p>
                    )}
                  </>
                )}
              </section>
              <section className="min-w-0 space-y-2 text-base">{children()}</section>
            </div>
          )}
        </div>
        {step && !indexOpen && (
          <div className="grid grid-cols-2 gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="h-14 text-base"
              disabled={!index}
              onClick={() => choose(index - 1)}
            >
              <ArrowLeft aria-hidden />
              {m.recipe_guide_previous({}, o)}
            </Button>
            {index + 1 < steps.length ? (
              <Button type="button" className="h-14 text-base" onClick={() => choose(index + 1)}>
                {m.recipe_guide_next({}, o)}
                <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button
                type="button"
                className="h-14 text-base"
                onClick={() => {
                  if (mark !== undefined) save();
                  move(undefined);
                  setOpen(false);
                }}
              >
                {m.recipe_guide_finish({}, o)}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
