import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, ChefHat } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import { readSteps, type Method, type ReadMethod } from '../pages/recipe-publication/guide';
import {
  dishAt,
  matchesReading,
  sameProgress,
  dishLimit,
  type Cooking,
  type SavedDish,
  type SavedDishes,
} from './recipe-guide';
import { dishSummary, SavedDishIssue } from './recipe-saved-dishes';

type Props = {
  trigger: Ref<HTMLButtonElement>;
  method: Method;
  read?: ReadMethod | undefined;
  // null is a deliberate restart for this visit. Only an untouched visit can use the stored place.
  position: string | null | undefined;
  move: (locator: string | undefined) => void;
  cooking: Cooking;
  saved: SavedDishes;
  fresh: boolean;
  restore: (dish: SavedDish) => void;
  title: string;
  invalid: boolean;
  children: () => ReactNode;
};

export function RecipeCookMode({
  trigger,
  method,
  read,
  position,
  move,
  title,
  invalid,
  children,
  cooking,
  saved,
  fresh,
  restore,
}: Props) {
  const { locale } = method;
  const o = { locale: locale as never };

  const [open, setOpen] = useState(false);
  const [resuming, setResuming] = useState(false);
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
  const steps = query.data ?? [];
  const mark = saved.blocked ? undefined : saved.items.find((dish) => dish.recipe === method.recipe);
  const stale =
    mark &&
    (!matchesReading(mark, method, cooking.input) ||
      (query.isSuccess && steps[mark.ordinal - 1]?.locator !== mark.locator));
  const resume = fresh && !stale ? mark : undefined;
  // Do not change quantities or checks until the freshly resolved block also agrees.
  useLayoutEffect(() => {
    if (!open || !resuming || !query.isSuccess) return;
    setResuming(false);
    if (resume && saved.reviewed(method.recipe)) restore(resume);
  }, [open, resuming, query.isSuccess, resume, restore, saved, method.recipe]);
  const index = position
    ? Math.max(
        0,
        steps.findIndex((item) => item.locator === position),
      )
    : 0;
  const step = steps[index];
  const current = step && dishAt(method, step, cooking);
  const unchanged = mark && !stale && current && sameProgress(mark, current);
  const full = !mark && saved.items.length >= dishLimit;
  function save() {
    if (!current || full) return;
    saved.replace(method.recipe, unchanged ? undefined : current);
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
    setResuming(next && !!resume);
    if (!next && step) move(step.locator);
    setIndexOpen(false);
    setOpen(next);
  }
  const stepTitle = (ordinal: number) => m.recipe_step_title({ number: String(ordinal) }, o);
  return (
    <Dialog open={open} onOpenChange={pause}>
      <DialogTrigger
        render={<Button ref={trigger} type="button" className="min-h-11 w-full sm:w-auto" disabled={invalid} />}
      >
        <ChefHat aria-hidden />
        {resume ? m.recipe_guide_restore({}, o) : position ? m.recipe_guide_resume({}, o) : m.recipe_guide_start({}, o)}
      </DialogTrigger>
      {resume && <p className="text-sm wrap-anywhere">{dishSummary(resume, locale)}</p>}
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
                  <Popover open={indexOpen} onOpenChange={setIndexOpen}>
                    <PopoverTrigger
                      render={<Button ref={toggle} type="button" variant="outline" className="min-h-11" />}
                    >
                      {m.recipe_guide_all({}, o)}
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="max-h-[min(var(--available-height),60dvh)] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain"
                    >
                      <PopoverTitle className="sr-only">{m.recipe_guide_all({}, o)}</PopoverTitle>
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
                    </PopoverContent>
                  </Popover>
                  {saved.enabled && !saved.blocked && !full && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-pressed={!!unchanged}
                      onClick={save}
                    >
                      <Bookmark aria-hidden className={unchanged ? 'fill-current' : ''} />
                      {unchanged
                        ? m.recipe_guide_clear({}, o)
                        : mark
                          ? m.recipe_guide_update({}, o)
                          : m.recipe_guide_save({}, o)}
                    </Button>
                  )}
                </div>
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
                {saved.issue && !stale ? null : stale ? (
                  <div role="status">
                    <p>{m.recipe_guide_changed({}, o)}</p>
                    <Button
                      type="button"
                      variant="link"
                      className="min-h-11 px-0"
                      onClick={(event) => {
                        if (saved.replace(method.recipe) && event.detail === 0) toggle.current?.focus();
                      }}
                    >
                      {m.recipe_guide_clear({}, o)}
                    </Button>
                  </div>
                ) : full ? (
                  <p role="status">{m.recipe_guide_limit({}, o)}</p>
                ) : mark ? (
                  <>
                    <p role="status" className="wrap-anywhere">
                      {m.recipe_guide_saved({ summary: dishSummary(mark, locale) }, o)}
                    </p>
                    {resume && !unchanged && !resuming && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => {
                          toggle.current?.focus();
                          setResuming(true);
                        }}
                      >
                        {m.recipe_guide_restore({}, o)}
                      </Button>
                    )}
                  </>
                ) : (
                  saved.enabled && <p className="text-sm text-muted-foreground">{m.recipe_guide_local({}, o)}</p>
                )}
              </section>
              <section className="min-w-0 space-y-2 text-base">{children()}</section>
            </div>
          )}
        </div>
        {step && (
          <div className="grid gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SavedDishIssue
              saved={saved}
              locale={locale}
              onReload={(keyboard) => {
                setIndexOpen(false);
                scroll.current?.scrollTo(0, 0);
                if (keyboard) toggle.current?.focus();
              }}
            />
            <div className="grid grid-cols-2 gap-3">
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
                  disabled={saved.blocked}
                  onClick={() => {
                    if (saved.enabled && !saved.replace(method.recipe)) return;
                    move(undefined);
                    setOpen(false);
                  }}
                >
                  {m.recipe_guide_finish({}, o)}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
