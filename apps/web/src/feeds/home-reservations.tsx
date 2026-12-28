import { useContext, useRef, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { SidebarContext } from '../shell/sidebar-controls';
import { homeTabNames } from './home-tab-names';
import type { HomeTopics, reservationPreview } from './tuning';

type Target = { id: string; phrase: string };

export function HomeReservations({
  review,
  current,
  title,
  elsewhere,
  overlaps,
  dirty,
  locked,
  release,
  edit,
}: {
  review: boolean;
  current: string;
  title: string;
  elsewhere: HomeTopics[];
  overlaps: ReturnType<typeof reservationPreview>;
  dirty: boolean;
  locked: boolean;
  release: (phrase: string) => void;
  edit: (id: string, phrase: string) => void;
}) {
  const { settings } = useContext(SidebarContext);
  const [target, setTarget] = useState<Target>();
  const cancel = useRef<HTMLButtonElement>(null);
  const names = homeTabNames(settings, getLocale(), { id: current, title });
  const name = (id: string) => names.find((tab) => tab.id === id)?.title ?? m.feeds_tune_new();

  function rules(owners: HomeTopics[]) {
    return (
      <ul className="grid min-w-0 gap-1">
        {owners.map(({ id, phrases }) => (
          <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
            <span className="min-w-0 flex-1 basis-28 wrap-anywhere">
              <strong>
                <bdi>{name(id)}</bdi>
              </strong>{' '}
              · <bdi>{phrases.join(', ')}</bdi>
            </span>
            {id === current ? (
              phrases.map((phrase) => (
                <Button
                  key={phrase}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
                  onClick={() => release(phrase)}
                >
                  {m.feeds_tune_only_remove({ phrase })}
                </Button>
              ))
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control"
                aria-label={[m.feeds_edit(), name(id), phrases.join(', ')].join(' · ')}
                onClick={() => (dirty ? setTarget({ id, phrase: phrases[0]! }) : edit(id, phrases[0]!))}
              >
                {m.feeds_edit()}
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <div aria-live="polite" className="grid min-w-0 gap-2 empty:hidden">
        {overlaps.length > 0 && (
          <>
            <p className="text-muted-foreground">{m.feeds_tune_only_resolve()}</p>
            {overlaps.map(({ item, owners, scope }) => (
              <div key={item.id + scope} className="grid min-w-0 gap-1 border-s-2 ps-3">
                <p className="font-medium wrap-anywhere">
                  <bdi>{item.title}</bdi>
                  {scope !== 'both' && (
                    <span className="text-muted-foreground">
                      {' '}
                      · {scope === 'session' ? m.feeds_tune_temporary() : m.feeds_tune_only_saved()}
                    </span>
                  )}
                </p>
                {rules(owners)}
              </div>
            ))}
          </>
        )}
      </div>
      {elsewhere.length > 0 && (
        <NativeDisclosure open={review} label={m.feeds_tune_elsewhere()}>
          {rules(elsewhere)}
        </NativeDisclosure>
      )}
      <AlertDialog open={!!target} onOpenChange={(open) => !open && setTarget(undefined)}>
        <AlertDialogContent initialFocus={cancel}>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              {m.feeds_edit()} · <bdi>{target && name(target.id)}</bdi>
            </AlertDialogTitle>
            <AlertDialogDescription>{m.feeds_tune_only_leave()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancel} type="button">
              {m.action_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={locked || !target}
              onClick={() => target && edit(target.id, target.phrase)}
            >
              {m.feeds_edit()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
