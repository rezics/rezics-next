import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { FollowAudienceChoices } from './follow-audience-choices';
import { GlobeIcon, LockKeyholeIcon, RotateCwIcon } from 'lucide-react';
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { useRecordDefault, type RecordAudience } from './record-audience';

const FollowVisibility = lazy(async () => ({ default: (await import('./follow-visibility')).FollowVisibility }));

type Props = {
  targetId: string;
  dismissPanel?: (() => void) | undefined;
  allowPublic?: boolean;
  isCurrent?: (() => boolean) | undefined;
  manageOnly?: boolean;
  showDirectory?: boolean;
  locale?: Locale | undefined;
  context?: string | undefined;
  panelTarget?: string | undefined;
  label: string;
  creating: boolean;
  following: boolean;
  pending: boolean;
  disabled: boolean;
  locked?: boolean;
  captured?: RecordAudience | undefined;
  retry?: boolean;
  submit: (value: RecordAudience) => void;
  renderMenu?:
    | ((label: string, choose: () => void, open: (source?: HTMLButtonElement) => void) => ReactNode)
    | undefined;
};

/** A draft lives only in this panel. Dismissing it must never arm a public write on the next click. */
export function FollowAction({
  targetId,
  dismissPanel,
  allowPublic = true,
  isCurrent,
  manageOnly = false,
  showDirectory = false,
  locale = getLocale(),
  context,
  panelTarget = context,
  label,
  creating,
  following,
  pending,
  disabled,
  locked,
  captured,
  retry,
  submit,
  renderMenu,
}: Props) {
  const options = { locale };
  const preferred = useRecordDefault('follow');
  const [held, setHeld] = useState<RecordAudience>();
  const audience = captured ?? (allowPublic ? (held ?? preferred) : 'private');
  const [draft, setDraft] = useState<RecordAudience>();
  const source = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const visibility = useRef<HTMLButtonElement>(null);
  const primary = useRef<HTMLButtonElement | null>(null);
  const [direction, setDirection] = useState(creating);
  if (direction !== creating) {
    setDirection(creating);
    setHeld(undefined);
    setDraft(undefined);
  }
  if ((disabled || locked) && draft !== undefined) setDraft(undefined);
  const editing = !creating && following && !locked;
  const title = creating || editing ? m.library_follow_visibility({}, options) : label;
  const name = (text: string) => (context ? `${text}: ${context}` : text);
  const labels = {
    private: m.library_visibility_private({}, options),
    public: m.library_visibility_public({}, options),
  };
  const help = {
    private: m.library_follow_private_help({}, options),
    public: m.library_follow_public_help({}, options),
  };
  const hold = () => {
    if (creating && !locked) setHeld(audience);
  };
  function open(button?: HTMLButtonElement) {
    if (disabled || locked || isCurrent?.() === false) return;
    hold();
    source.current = button ?? null;
    setDraft(audience);
  }
  function commit(value: RecordAudience) {
    if (disabled || isCurrent?.() === false) return;
    setDraft(undefined);
    submit(value);
  }
  const inline = useRef<HTMLDivElement>(null);
  const canChoose = !locked && ((creating && allowPublic) || editing);
  const secondary = useSecondaryAction((button) => {
    if (dismissPanel) inline.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    else open(button);
  }, disabled || !canChoose);
  const choice = draft ?? audience;
  const panelShortcuts = dismissPanel ? { ...secondary, 'aria-keyshortcuts': 'Shift+F10' } : {};
  const showAudience = creating && (audience === 'public' || retry || !allowPublic);
  const directLabel = showAudience ? `${label} · ${labels[audience]}` : label;
  const direct = (
    <Button
      onPointerDownCapture={hold}
      onFocusCapture={hold}
      {...secondary}
      ref={primary}
      type="button"
      variant="outline"
      className="ui-control relative z-10 max-w-full min-w-0 shrink whitespace-normal wrap-anywhere"
      aria-label={name(directLabel)}
      aria-description={creating ? help[audience] : undefined}
      aria-keyshortcuts={canChoose ? 'Shift+F10' : undefined}
      aria-busy={pending}
      disabled={disabled}
      focusableWhenDisabled={pending}
      onClick={(event) => (manageOnly ? open(event.currentTarget) : commit(audience))}
    >
      {retry && <RotateCwIcon aria-hidden />}
      {creating && (audience === 'private' ? <LockKeyholeIcon aria-hidden /> : <GlobeIcon aria-hidden />)}
      {directLabel}
    </Button>
  );
  const close = dismissPanel ?? (() => setDraft(undefined));
  const panel = editing ? (
    <Suspense fallback={<p role="status">{m.library_follow_loading({}, options)}</p>}>
      <FollowVisibility
        targetId={targetId}
        locale={locale}
        isCurrent={isCurrent}
        showDirectory={showDirectory}
        allowPublic={allowPublic}
        close={close}
        remove={
          !manageOnly && (
            <Button
              {...panelShortcuts}
              type="button"
              className="ui-control me-auto"
              variant="ghost"
              disabled={disabled}
              onClick={() => commit(audience)}
            >
              {label}
            </Button>
          )
        }
      />
    </Suspense>
  ) : (
    <>
      <FollowAudienceChoices
        locale={locale}
        allowPublic={allowPublic}
        value={choice}
        select={setDraft}
        disabled={disabled}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" className="ui-control" variant="ghost" onClick={close}>
          {m.action_cancel({}, options)}
        </Button>
        <Button
          {...panelShortcuts}
          type="button"
          className="ui-control"
          disabled={disabled}
          onClick={() => commit(choice)}
        >
          {label} · {labels[choice]}
        </Button>
      </div>
    </>
  );
  if (dismissPanel && canChoose)
    return (
      <div ref={inline} className="grid w-full min-w-0 gap-4" onFocusCapture={hold} onPointerDownCapture={hold}>
        {panel}
      </div>
    );
  return (
    <>
      {renderMenu ? (
        <div className="contents" onPointerDownCapture={hold} onFocusCapture={hold}>
          {renderMenu(directLabel, () => (manageOnly ? open() : commit(audience)), open)}
        </div>
      ) : (
        direct
      )}
      {!renderMenu && canChoose && !manageOnly && (
        <Button
          type="button"
          ref={visibility}
          variant="link"
          className="ui-control relative z-10 h-auto max-w-full px-1 text-sm font-normal whitespace-normal text-muted-foreground underline underline-offset-4"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={name(title)}
          onFocus={hold}
          onPointerDown={hold}
          onClick={(event) => open(event.currentTarget)}
        >
          {m.library_destination_visibility({}, options)}
        </Button>
      )}
      {renderMenu && retry && direct}
      <Dialog
        open={draft !== undefined}
        onOpenChange={(value) => {
          if (!value) setDraft(undefined);
        }}
      >
        <DialogContent
          {...(editing ? { initialFocus: heading } : {})}
          showCloseButton={false}
          className="max-h-[90dvh] gap-4 overflow-y-auto rounded-3xl p-5 sm:max-w-sm"
          finalFocus={() =>
            source.current?.isConnected && !source.current.disabled
              ? source.current
              : (visibility.current ?? primary.current ?? true)
          }
        >
          <DialogTitle ref={heading} tabIndex={-1} className="leading-snug wrap-anywhere">
            {title}
            {panelTarget && <bdi className="mt-1 block text-sm font-normal text-muted-foreground">{panelTarget}</bdi>}
          </DialogTitle>
          {draft !== undefined && panel}
        </DialogContent>
      </Dialog>
    </>
  );
}
