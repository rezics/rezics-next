import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ChevronDownIcon, GlobeIcon, LockKeyholeIcon, RotateCwIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { useRecordDefault, type RecordAudience } from './record-audience';
import { recordHref } from './record-links';

type Props = {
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
  renderMenu?: ((choose: () => void, open: (source: HTMLButtonElement) => void) => ReactNode) | undefined;
};

/** A draft lives only in this panel. Dismissing it must never arm a public write on the next click. */
export function FollowAction({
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
  const audience = captured ?? held ?? preferred;
  const [draft, setDraft] = useState<RecordAudience>();
  const source = useRef<HTMLButtonElement | null>(null);
  const primary = useRef<HTMLButtonElement | null>(null);
  const [direction, setDirection] = useState(creating);
  if (direction !== creating) {
    setDirection(creating);
    setHeld(undefined);
    setDraft(undefined);
  }
  if (disabled && draft !== undefined) setDraft(undefined);
  const title = creating
    ? m.library_follow_visibility({}, options)
    : following
      ? m.library_following({}, options)
      : label;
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
    if (disabled) return;
    hold();
    source.current = button ?? null;
    setDraft(audience);
  }
  function commit(value: RecordAudience) {
    if (disabled) return;
    setDraft(undefined);
    submit(value);
  }
  const secondary = useSecondaryAction(open, disabled);
  const disclosure = useSecondaryAction(open, disabled || locked);
  const choice = draft ?? audience;
  const showAudience = creating && (audience === 'public' || retry);
  const directLabel = showAudience ? `${label} · ${labels[audience]}` : label;
  const direct = (
    <ButtonGroup
      className="relative z-10 max-w-full"
      aria-label={name(title)}
      onPointerDownCapture={hold}
      onFocusCapture={hold}
    >
      <Button
        {...secondary}
        ref={primary}
        type="button"
        variant="outline"
        className="ui-control min-w-0 shrink whitespace-normal wrap-anywhere"
        aria-label={name(directLabel)}
        aria-description={creating ? help[audience] : undefined}
        aria-keyshortcuts="Shift+F10"
        aria-busy={pending}
        disabled={disabled}
        focusableWhenDisabled={pending}
        onClick={() => commit(audience)}
      >
        {retry && <RotateCwIcon aria-hidden />}
        {creating && (audience === 'private' ? <LockKeyholeIcon aria-hidden /> : <GlobeIcon aria-hidden />)}
        {directLabel}
      </Button>
      {!locked && (creating || following) && (
        <Button
          {...disclosure}
          type="button"
          variant="outline"
          size="icon"
          className="ui-touch-target"
          disabled={disabled}
          aria-label={name(creating ? title : m.saved_manage_audience({}, options))}
          aria-haspopup="dialog"
          aria-expanded={draft !== undefined}
          title={creating ? title : m.saved_manage_audience({}, options)}
          onClick={(event) => open(event.currentTarget)}
        >
          <ChevronDownIcon aria-hidden />
        </Button>
      )}
    </ButtonGroup>
  );
  return (
    <>
      {renderMenu ? renderMenu(() => (creating ? open() : commit(audience)), open) : direct}
      {renderMenu && retry && direct}
      <Dialog
        open={draft !== undefined}
        onOpenChange={(value) => {
          if (!value) setDraft(undefined);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-h-[90dvh] gap-4 overflow-y-auto rounded-3xl p-5 sm:max-w-sm"
          finalFocus={() =>
            source.current?.isConnected && !source.current.disabled ? source.current : (primary.current ?? true)
          }
        >
          <DialogTitle className="leading-snug wrap-anywhere">
            {title}
            {panelTarget && <bdi className="mt-1 block text-sm font-normal text-muted-foreground">{panelTarget}</bdi>}
          </DialogTitle>
          {creating && (
            <RadioGroup
              className="gap-1"
              aria-label={title}
              disabled={locked || disabled}
              value={choice}
              onValueChange={(next) => {
                if (next === 'private' || next === 'public') setDraft(next);
              }}
            >
              {(['private', 'public'] as const).map((value) => (
                <label
                  key={value}
                  className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-3 hover:bg-muted/60 has-data-checked:bg-muted"
                >
                  <RadioGroupItem className="mt-0.5" value={value} />
                  <span className="grid gap-1">
                    <span className="flex items-center gap-2 font-medium">
                      {value === 'private' ? (
                        <LockKeyholeIcon aria-hidden className="size-4" />
                      ) : (
                        <GlobeIcon aria-hidden className="size-4" />
                      )}
                      {labels[value]}
                    </span>
                    <span className="text-sm text-muted-foreground">{help[value]}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          )}
          {!creating && following && !locked && (
            <a
              className={buttonVariants({ className: 'ui-control' })}
              href={recordHref(locale, { kind: 'following', audience: 'all' })}
            >
              {m.saved_manage_audience({}, options)}
            </a>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" className="ui-control" variant="ghost" onClick={() => setDraft(undefined)}>
              {m.action_cancel({}, options)}
            </Button>
            <Button
              type="button"
              variant={creating ? 'default' : 'outline'}
              className="ui-control"
              disabled={disabled}
              onClick={() => commit(choice)}
            >
              {label}
              {creating && <> · {labels[choice]}</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
