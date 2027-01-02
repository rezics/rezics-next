import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { initials } from '@rezics/ui/avatar-initials';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ExternalLinkIcon, Link2Icon, UploadIcon, Undo2Icon } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useRouter } from '@tanstack/react-router';
import { Menu } from '@rezics/ui/menu';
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
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { localizeUrl } from '../paraglide/runtime.js';
import { useCommunityManagementAdmission } from './community-management';
import { ImageCredit } from './community-presentation-parts';
import {
  createRealmAppearance,
  realmAppearanceHasUnsavedChanges,
  realmPresentationChanges,
  realmImageSource,
  type RealmAppearanceAdapter,
  type RealmAppearanceDraft,
  type RealmAppearanceRead,
  type RealmAppearanceSnapshot,
  type RealmAppearanceSelection,
  type RealmImageSlot,
  type RealmPresentationImage,
  type RealmPresentationOptional,
  type RealmRulesSummary,
} from './realm-presentation';
import { realmAppearanceReference, type RealmAppearanceReference } from './realm-appearance-reference';
import type { RealmAppearanceCallerLifetime } from './realm-appearance-caller-lifetime';
import { RealmAppearanceDeparture } from './realm-appearance-departure';
import { RealmRulesAuthoringPanel } from './realm-rules-authoring/panel';
import { ReportChoices } from './realm-rules-authoring/report-choices';

const appearanceButtonClass = 'ui-control shrink text-center leading-snug';

function ImagePreview({
  image,
  title,
  banner = false,
  pending,
  children,
}: {
  image: RealmPresentationOptional<RealmPresentationImage>;
  title: string;
  banner?: boolean;
  children?: ReactNode;
  pending?: string | undefined;
}) {
  const failureId = useId();
  const src = realmImageSource(image);
  const [attempt, setAttempt] = useState<{
    generation: number;
    state: 'loading' | 'recovering' | 'failed' | 'loaded';
  }>({ generation: 0, state: 'loading' });
  const attemptRef = useRef(attempt);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function settle(state: 'failed' | 'loaded') {
    if (
      !mounted.current ||
      attemptRef.current !== attempt ||
      (attempt.state !== 'loading' && attempt.state !== 'recovering')
    )
      return;
    const next = { ...attempt, state };
    attemptRef.current = next;
    setAttempt(next);
  }
  function retry() {
    if (!mounted.current || attemptRef.current !== attempt || attempt.state !== 'failed' || !src) return;
    const next = { generation: attempt.generation + 1, state: 'recovering' as const };
    attemptRef.current = next;
    setAttempt(next);
  }
  const value = image.state === 'available' ? image.value : null;
  const loaded = src !== null && attempt.state === 'loaded';
  const position = value?.focalPoint ? `${value.focalPoint.x * 100}% ${value.focalPoint.y * 100}%` : undefined;
  const imageProps = {
    alt: '',
    style: { objectPosition: position, visibility: attempt.state === 'failed' ? ('hidden' as const) : undefined },
    onLoad: () => settle('loaded'),
    onError: () => settle('failed'),
  };
  if (banner && image.state === 'none') return null;
  return (
    <div className="min-w-0 space-y-2">
      {banner ? (
        src && (
          <div
            hidden={attempt.state === 'failed' || attempt.state === 'recovering'}
            className="h-24 overflow-hidden rounded-xl bg-muted sm:h-36"
            style={value?.placeholder ? { backgroundColor: value.placeholder.color } : undefined}
          >
            <img key={attempt.generation} {...imageProps} src={src} className="size-full object-cover" />
          </div>
        )
      ) : (
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Avatar className="size-14 sm:size-16">
            {src && (
              <AvatarImage
                key={attempt.generation}
                keepMounted
                {...imageProps}
                src={src}
                className="absolute inset-0"
              />
            )}
            <AvatarFallback className="text-2xl sm:text-3xl">{initials(title)}</AvatarFallback>
          </Avatar>
          {children}
        </div>
      )}
      {pending ? (
        <p className="text-sm text-muted-foreground">{pending}</p>
      ) : image.state === 'unavailable' ||
        attempt.state === 'failed' ||
        attempt.state === 'recovering' ||
        (image.state === 'available' && !src) ? (
        <p id={failureId} className="text-sm text-muted-foreground">
          {banner ? m.realm_appearance_banner() : m.realm_appearance_icon()} · {m.realm_appearance_image_unavailable()}
        </p>
      ) : null}
      {src && attempt.state === 'failed' && !pending ? (
        <Button
          type="button"
          variant="outline"
          className={appearanceButtonClass}
          aria-describedby={failureId}
          onClick={retry}
        >
          {m.realm_appearance_retry_image_preview()}
        </Button>
      ) : null}
      {value && loaded ? <ImageCredit full image={value} slot={banner ? 'banner' : 'avatar'} /> : null}
    </div>
  );
}

function IdentityPreview({
  title,
  images,
  pending,
  children,
}: {
  title: string;
  images: RealmAppearanceDraft;
  children?: ReactNode;
  pending?: (slot: RealmImageSlot) => string | undefined;
}) {
  return (
    <div className="min-w-0 space-y-4 wrap-anywhere">
      <ImagePreview
        key={'banner-' + imagePreviewKey(images.banner)}
        image={images.banner}
        title={title}
        banner
        pending={pending?.('banner')}
      />
      <ImagePreview
        key={'avatar-' + imagePreviewKey(images.avatar)}
        image={images.avatar}
        title={title}
        pending={pending?.('avatar')}
      >
        <p dir="auto" className="min-w-0 text-xl leading-tight font-semibold tracking-tight sm:text-3xl">
          {children ?? title}
        </p>
      </ImagePreview>
    </div>
  );
}

function ImageUpload({
  label,
  describedBy,
  disabled,
  onFile,
}: {
  label: string;
  describedBy: string;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm shrink px-2 sm:px-3"
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <UploadIcon aria-hidden className="hidden min-[22rem]:block" />
        {m.realm_appearance_upload()}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        disabled={disabled}
        accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
        aria-label={label + ': ' + m.realm_appearance_upload()}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

function RulesPreview({
  rules,
  comparing,
  reviewLink,
}: {
  rules: RealmPresentationOptional<RealmRulesSummary>;
  reviewLink?: string;
  comparing?: RealmRulesSummary | undefined;
}) {
  const router = useRouter({ warn: false });
  const id = useId();
  if (rules.state !== 'available') {
    return (
      <p className="text-sm text-muted-foreground" data-rules-preview-state={rules.state}>
        {rules.state === 'none' ? m.realm_appearance_no_rules() : m.realm_appearance_rules_unavailable()}
      </p>
    );
  }
  const href = rulesHref(rules.value.postId, rules.value.revisionId);
  return (
    <div className="min-w-0 space-y-1 wrap-anywhere" data-rules-preview-state="available">
      <p id={id + '-title'} className={comparing?.title === rules.value.title ? 'sr-only' : 'font-medium'} dir="auto">
        {rules.value.title}
      </p>
      {rules.value.summary && (!reviewLink || rules.value.summary !== comparing?.summary) && (
        <p dir="auto" className="max-w-prose whitespace-pre-wrap text-muted-foreground">
          {rules.value.summary}
        </p>
      )}
      {(reviewLink || !comparing || comparing.sections.length > 0 || rules.value.sections.length > 0) && (
        <ReportChoices key={href} sections={rules.value.sections} />
      )}
      <div className="flex min-w-0 flex-wrap items-start gap-x-5">
        <a
          href={href}
          target={reviewLink ? '_blank' : undefined}
          rel={reviewLink ? 'noopener noreferrer' : undefined}
          aria-describedby={id + '-title ' + id + '-return'}
          className="inline-flex min-w-0 ui-control items-center rounded-sm text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={(event) => {
            if (
              reviewLink ||
              !router ||
              event.defaultPrevented ||
              event.button ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey
            )
              return;
            event.preventDefault();
            void router.navigate({ href });
          }}
        >
          {reviewLink ?? m.realm_appearance_open_revision()}
          {reviewLink && <ExternalLinkIcon className="ms-1 size-4" aria-hidden />}
        </a>
        <span id={id + '-return'} className="sr-only">
          {reviewLink ? m.revision_history_new_tab() : m.rwrealmrevision_return()}
        </span>
        <Menu
          key={href}
          title={m.rwrealmrevision_address()}
          trigger={
            <Button type="button" variant="ghost" className="ui-control">
              {m.rwrealmrevision_address()}
            </Button>
          }
          content={
            <div className="w-sm max-w-full space-y-2">
              <p className="text-sm text-muted-foreground">
                {reviewLink ? m.revision_history_new_tab() : m.rwrealmrevision_return()}
              </p>
              <Textarea
                aria-label={m.rwrealmrevision_address()}
                value={href}
                readOnly
                dir="ltr"
                rows={4}
                className="bg-background font-mono [overflow-wrap:anywhere]"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          }
        />
      </div>
    </div>
  );
}

function SameTitleRules({
  current,
  proposed,
  preview,
}: {
  current: RealmRulesSummary;
  proposed: RealmRulesSummary;
  preview: boolean;
}) {
  function side(rules: RealmRulesSummary, other: RealmRulesSummary, label: string, link: string) {
    return (
      <section aria-label={label} className="min-w-0 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
          <h4 className="font-semibold">{label}</h4>
          <ResourceIdentifier
            label={m.realm_rules_authoring_revision()}
            value={rules.revisionId}
            peers={[other.revisionId]}
          />
        </div>
        <RulesPreview rules={{ state: 'available', value: rules }} comparing={other} reviewLink={link} />
      </section>
    );
  }

  return (
    <div className="min-w-0 space-y-2 wrap-anywhere">
      <p className="font-medium" dir="auto">
        {current.title || m.realm_rules_authoring_title_unknown()}
      </p>
      {current.summary && current.summary === proposed.summary && (
        <p className="max-w-prose whitespace-pre-wrap text-muted-foreground" dir="auto">
          {current.summary}
        </p>
      )}
      <div className="grid min-w-0 gap-3 md:grid-cols-2 md:gap-6">
        {side(current, proposed, m.realm_rules_authoring_attached(), m.realm_rules_authoring_read())}
        {side(
          proposed,
          current,
          preview ? m.realm_rules_linked() : m.realm_appearance_draft(),
          preview ? m.realm_rules_read_linked() : m.realm_appearance_open_revision(),
        )}
      </div>
    </div>
  );
}

function imagePreviewKey(image: RealmPresentationOptional<RealmPresentationImage>) {
  return image.state === 'available'
    ? JSON.stringify([image.state, image.value.id, image.value.digest, realmImageSource(image), image.value.credit])
    : image.state;
}

type Selection = {
  generation: number;
  owner: object;
  callerId: number;
  callerTicket: number;
  head: string | null;
  slot: RealmImageSlot | 'rules';
  source: RealmAppearanceRead;
  link: string;
  reference: RealmAppearanceReference | null;
  invalid: boolean;
  candidate: RealmAppearanceSelection | null;
  busy: boolean;
  unavailable: boolean;
};

type FocusRequest = {
  kind: 'selection' | 'clear' | 'return';
  owner: object;
  callerId: number;
  callerTicket: number;
  source: RealmAppearanceRead;
  head: string;
  generation: number;
  slot: RealmImageSlot | 'rules';
  expected: Element | null;
  returnTo?: 'selector' | 'opener';
  opener?: HTMLButtonElement | null;
};

function rulesHref(postId: string, revisionId: string) {
  return localizeUrl(new URL(`/posts/${postId}/revisions/${revisionId}`, 'https://rezics.local')).pathname;
}

function appearanceLabel(slot: RealmImageSlot | 'rules') {
  return slot === 'avatar'
    ? m.realm_appearance_icon()
    : slot === 'banner'
      ? m.realm_appearance_banner()
      : m.realm_appearance_rules();
}

function ConflictReview({
  current,
  draft,
  pending,
  onChoose,
}: {
  current: RealmAppearanceSnapshot;
  draft: RealmAppearanceDraft;
  pending: (slot: RealmImageSlot) => string | undefined;
  onChoose?: ((resetDraft: boolean, slot: RealmImageSlot | 'rules') => void) | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const changes = realmPresentationChanges(current.presentation, draft.presentation);
  const sharedTitle =
    current.rules.state === 'available' &&
    draft.rules.state === 'available' &&
    current.rules.value.title === draft.rules.value.title
      ? current.rules.value.title
      : null;
  const slots = (['avatar', 'banner', 'rules'] as const).filter((slot) => changes[slot]);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, [current.head]);

  function sideHeading(
    label: string,
    slot: RealmImageSlot | 'rules',
    side: RealmAppearanceDraft,
    other: RealmAppearanceDraft,
  ) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <h5 className="font-medium text-muted-foreground">{label}</h5>
        {slot === 'rules' &&
          sharedTitle !== null &&
          side.rules.state === 'available' &&
          other.rules.state === 'available' && (
            <ResourceIdentifier
              label={m.realm_rules_authoring_revision()}
              value={side.rules.value.revisionId}
              peers={[other.rules.value.revisionId]}
            />
          )}
      </div>
    );
  }

  function preview(slot: RealmImageSlot | 'rules', side: RealmAppearanceDraft, other: RealmAppearanceDraft) {
    if (slot === 'rules') {
      if (!side.presentation.rules) return <p>{m.realm_appearance_no_rules()}</p>;
      if (side.rules.state !== 'available') return <p>{m.realm_appearance_rules_unavailable()}</p>;
      return <RulesPreview rules={side.rules} comparing={other.rules.value ?? undefined} />;
    }
    if (!side.presentation[slot === 'avatar' ? 'avatarMediaId' : 'bannerMediaId'])
      return <p className="text-muted-foreground">{m.realm_appearance_no_image()}</p>;
    if (side[slot].state === 'none') return <p>{m.realm_appearance_image_unavailable()}</p>;
    return (
      <ImagePreview
        key={imagePreviewKey(side[slot])}
        image={side[slot]}
        title={current.title}
        banner={slot === 'banner'}
        pending={side === draft ? pending(slot) : undefined}
      />
    );
  }

  return (
    <section aria-labelledby={id} className="min-w-0 space-y-5 wrap-anywhere" data-conflict-review>
      <h3 ref={heading} tabIndex={-1} id={id} className="text-lg font-semibold outline-none">
        {slots.length ? m.realm_appearance_compare() : m.realm_appearance_matches()}
      </h3>
      {slots.map((slot) => {
        const key = slot === 'rules' ? 'rules' : slot === 'avatar' ? 'avatarMediaId' : 'bannerMediaId';
        const removing = !draft.presentation[key];
        return (
          <section key={slot} aria-labelledby={id + slot} className="space-y-3 border-t pt-4">
            <h4 id={id + slot} className="flex flex-wrap items-baseline gap-x-3 font-semibold">
              {appearanceLabel(slot)}
              <span className={removing ? 'font-medium text-destructive' : 'font-medium'}>
                {removing
                  ? m.realm_appearance_remove_on_save()
                  : current.presentation[key]
                    ? m.realm_appearance_replace_on_save()
                    : m.realm_appearance_add_on_save()}
              </span>
            </h4>
            {slot === 'rules' && sharedTitle && (
              <p className="font-medium" dir="auto">
                {sharedTitle}
              </p>
            )}
            <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-6">
              <div className="min-w-0 space-y-2" data-conflict-current>
                {sideHeading(m.realm_appearance_current(), slot, current, draft)}
                {preview(slot, current, draft)}
              </div>
              <div className="min-w-0 space-y-2" data-conflict-draft>
                {sideHeading(m.realm_appearance_draft(), slot, draft, current)}
                {preview(slot, draft, current)}
              </div>
            </div>
          </section>
        );
      })}
      {onChoose && (
        <div className="flex flex-wrap items-start gap-3 border-t pt-4">
          <Button type="button" className={appearanceButtonClass} onClick={() => onChoose(false, slots[0] ?? 'avatar')}>
            {m.realm_appearance_review()}
          </Button>
          {slots.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger render={<Button type="button" variant="outline" className={appearanceButtonClass} />}>
                {m.realm_appearance_use_current()}
              </AlertDialogTrigger>
              <AlertDialogContent initialFocus={cancel} className="min-w-0 grid-cols-[minmax(0,1fr)]">
                <AlertDialogHeader>
                  <AlertDialogTitle>{m.realm_appearance_discard_title()}</AlertDialogTitle>
                  <AlertDialogDescription>{m.realm_appearance_discard_help()}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel ref={cancel} variant="outline" className={appearanceButtonClass}>
                    {m.editor_cancel()}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    className={appearanceButtonClass}
                    onClick={() => onChoose(true, slots[0]!)}
                  >
                    {m.realm_appearance_discard()}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
    </section>
  );
}

/** Reusable settings Pattern. Pages provide only current native data and ordinary command transport. */
export function RealmAppearanceSettings({
  active = true,
  realmId,
  initial,
  adapter,
  lifetime,
  renderWorkspaceTitle,
}: {
  active?: boolean;
  renderWorkspaceTitle?: ((title: string) => ReactNode) | undefined;
  realmId: string;
  initial: RealmAppearanceRead;
  adapter: RealmAppearanceAdapter;
  lifetime?: RealmAppearanceCallerLifetime;
}) {
  const control = useMemo(
    () => createRealmAppearance(realmId, initial, adapter, undefined, lifetime),
    [realmId, adapter, lifetime],
  );
  const state = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  const [selectionState, setSelectionState] = useState<Selection | null>(null);
  const [rulesAuthoringActive, setRulesAuthoringActive] = useState(false);
  const selectionRef = useRef<Selection | null>(null);
  const [usedReferences, setUsedReferences] = useState<
    Partial<Record<RealmImageSlot, { owner: object; callerId: number; reference: RealmAppearanceReference }>>
  >({});
  const [clearState, setClearState] = useState<{
    slot: RealmImageSlot | 'rules';
    owner: object;
    callerId: number;
    callerTicket: number;
    source: RealmAppearanceRead;
    head: string;
    generation: number;
    opener: HTMLButtonElement | null;
  } | null>(null);
  const focusRequest = useRef<FocusRequest | null>(null);
  const selectionTriggers = useRef<Partial<Record<RealmImageSlot | 'rules', HTMLButtonElement | null>>>({});
  const clearTriggers = useRef<Partial<Record<RealmImageSlot | 'rules', HTMLButtonElement | null>>>({});
  const returnAfterReview = useRef<RealmImageSlot | 'rules' | null>(null);
  const referenceInput = useRef<HTMLInputElement | null>(null);
  const clearBoundary = useRef<HTMLDivElement | null>(null);
  const ids = useId();
  const callerId = lifetime?.id ?? 0;
  const incoming = useRef(initial);
  const previousOwner = useRef(control);
  const previousCaller = useRef(callerId);
  const read = initial !== incoming.current ? initial : state.read;
  const visible = useCommunityManagementAdmission(
    'appearance',
    (!lifetime || lifetime.current()) &&
      read.kind === 'ready' &&
      read.snapshot.realmId === realmId &&
      read.snapshot.state === 'active' &&
      read.snapshot.canManage,
  );
  const checking = state.followUp && !state.busy && active && visible && state.read === read;
  useVisibleRead(state, checking ? 0 : null, () => {
    if (control.getSnapshot() === state && (!lifetime || lifetime.current())) void control.refresh();
  });
  const visibleSelection =
    selectionState?.owner === control &&
    selectionState.callerId === callerId &&
    selectionState.source === initial &&
    read.kind === 'ready' &&
    selectionState.head === read.snapshot.head
      ? selectionState
      : null;
  const clear =
    clearState?.owner === control &&
    clearState.callerId === callerId &&
    clearState.source === initial &&
    (!lifetime || lifetime.owns(clearState.callerTicket)) &&
    read.kind === 'ready' &&
    clearState.head === read.snapshot.head
      ? clearState.slot
      : null;
  const departureBaseline =
    state.read.kind === 'ready'
      ? state.read.snapshot.presentation
      : initial.kind === 'ready'
        ? initial.snapshot.presentation
        : undefined;
  const departureAuthority =
    visible &&
    (!lifetime || lifetime.current()) &&
    state.draft !== null &&
    (read.kind === 'ready'
      ? read.snapshot.realmId === realmId && read.snapshot.state === 'active' && read.snapshot.canManage
      : read.kind === 'unavailable' &&
        (state.read.kind === 'unavailable' ||
          (state.read.kind === 'ready' &&
            state.read.snapshot.realmId === realmId &&
            state.read.snapshot.state === 'active' &&
            state.read.snapshot.canManage)));
  const changedReference = Boolean(
    visibleSelection &&
    (visibleSelection.link.trim() !== '' ||
      visibleSelection.reference ||
      visibleSelection.candidate ||
      visibleSelection.busy),
  );
  const departureDirty =
    departureAuthority && (realmAppearanceHasUnsavedChanges(state, departureBaseline) || changedReference);
  const withDeparture = (children: ReactNode) => (
    <RealmAppearanceDeparture
      active={departureAuthority}
      dirty={departureDirty}
      unresolvedSave={state.phase === 'saving' || state.phase === 'uncertain'}
    >
      {children}
    </RealmAppearanceDeparture>
  );
  const rulesGroup = useRef<HTMLDivElement>(null);
  const selectionGeneration = useRef(0);
  function setSelection(value: Selection | null) {
    if (value === null) {
      selectionGeneration.current++;
      focusRequest.current = null;
    }
    selectionRef.current = value;
    setSelectionState(value);
  }
  function setClear(value: RealmImageSlot | 'rules' | null) {
    if (value === null) {
      selectionGeneration.current++;
      focusRequest.current = null;
      setClearState(null);
      return;
    }
    const current = control.getSnapshot().read;
    if (!control.selectable() || current.kind !== 'ready') return;
    const callerTicket = lifetime?.ticket() ?? 0;
    if (lifetime && (!lifetime.current() || !lifetime.owns(callerTicket))) return;
    control.cancelUpload();
    setSelection(null);
    const generation = ++selectionGeneration.current;
    const opener = clearTriggers.current[value] ?? (document.activeElement as HTMLButtonElement | null);
    const next = {
      slot: value,
      owner: control,
      callerId,
      callerTicket,
      source: initial,
      head: current.snapshot.head,
      generation,
      opener,
    };
    setClearState(next);
    focusRequest.current = {
      kind: 'clear',
      ...next,
      expected: document.activeElement,
    };
  }
  function currentSelection(selected: Selection) {
    const current = selectionRef.current;
    const snapshot = control.getSnapshot();
    return (
      current?.generation === selected.generation &&
      current.owner === control &&
      current.callerId === callerId &&
      current.callerTicket === selected.callerTicket &&
      current.head === selected.head &&
      current.slot === selected.slot &&
      current.link === selected.link &&
      current.source === incoming.current &&
      current.source === selected.source &&
      (!lifetime || (lifetime.current() && lifetime.owns(selected.callerTicket))) &&
      snapshot.read.kind === 'ready' &&
      snapshot.read.snapshot.head === selected.head
    );
  }
  function closeSelection(selected: Selection) {
    const expected = document.activeElement;
    setSelection(null);
    focusRequest.current = {
      kind: 'return',
      owner: control,
      callerId,
      callerTicket: selected.callerTicket,
      source: selected.source,
      head: selected.head ?? '',
      generation: selectionGeneration.current,
      slot: selected.slot,
      expected,
      returnTo: 'selector',
    };
  }
  function closeClear(current: NonNullable<typeof clearState>, returnTo: 'selector' | 'opener') {
    const expected = document.activeElement;
    setClear(null);
    focusRequest.current = {
      kind: 'return',
      owner: control,
      callerId,
      callerTicket: current.callerTicket,
      source: current.source,
      head: current.head,
      generation: selectionGeneration.current,
      slot: current.slot,
      expected,
      returnTo,
      opener: current.opener,
    };
  }
  function focusRequestIsCurrent(request: FocusRequest) {
    const current = control.getSnapshot().read;
    return (
      request.owner === control &&
      request.callerId === callerId &&
      request.generation === selectionGeneration.current &&
      request.source === incoming.current &&
      (!lifetime || (lifetime.current() && lifetime.owns(request.callerTicket))) &&
      visible &&
      request.head !== '' &&
      current.kind === 'ready' &&
      current.snapshot.realmId === realmId &&
      current.snapshot.state === 'active' &&
      current.snapshot.canManage &&
      current.snapshot.head === request.head
    );
  }
  function openSelection(slot: RealmImageSlot | 'rules') {
    if (!control.selectable()) return;
    control.cancelUpload();
    const snapshot = control.getSnapshot();
    const head = snapshot.read.kind === 'ready' ? snapshot.read.snapshot.head : null;
    const next: Selection = {
      generation: ++selectionGeneration.current,
      owner: control,
      callerId,
      callerTicket: lifetime?.ticket() ?? 0,
      head,
      slot,
      source: initial,
      link: '',
      reference: null,
      invalid: false,
      candidate: null,
      busy: false,
      unavailable: false,
    };
    setSelection(next);
    focusRequest.current = {
      kind: 'selection',
      owner: control,
      callerId,
      callerTicket: next.callerTicket,
      source: initial,
      head: next.head ?? '',
      generation: next.generation,
      slot,
      expected: document.activeElement,
    };
  }
  useLayoutEffect(() => {
    const previousRead = incoming.current;
    const ownerChanged = previousOwner.current !== control;
    const callerChanged = previousCaller.current !== callerId;
    const previousHead = previousRead.kind === 'ready' ? previousRead.snapshot.head : null;
    const currentHead = initial.kind === 'ready' ? initial.snapshot.head : null;
    incoming.current = initial;
    previousOwner.current = control;
    previousCaller.current = callerId;
    control.observe(initial);
    if (ownerChanged || callerChanged || previousRead !== initial || previousHead !== currentHead) {
      setSelection(null);
      setClear(null);
    }
  }, [control, initial, callerId]);
  useLayoutEffect(() => {
    const slot = returnAfterReview.current;
    if (slot) {
      returnAfterReview.current = null;
      if (state.phase === 'idle' && control.editable()) selectionTriggers.current[slot]?.focus();
    }
    const request = focusRequest.current;
    if (!request) return;
    focusRequest.current = null;
    if (!focusRequestIsCurrent(request)) return;
    if (request.kind !== 'return' && document.activeElement !== request.expected) return;
    if (
      request.kind === 'return' &&
      document.activeElement !== request.expected &&
      document.activeElement !== document.body
    )
      return;
    if (request.kind === 'selection') {
      const selected = selectionRef.current;
      if (selected?.generation === request.generation && currentSelection(selected)) referenceInput.current?.focus();
    } else if (request.kind === 'clear') {
      if (clearState?.generation === request.generation && clearState.slot === request.slot)
        clearBoundary.current?.focus();
    } else if (selectionState === null && clearState === null) {
      const target =
        request.returnTo === 'opener' && request.opener?.isConnected && !request.opener.disabled
          ? request.opener
          : selectionTriggers.current[request.slot];
      if (target?.isConnected && !target.disabled) target.focus();
    }
  }, [control, initial, callerId, read, selectionState, clearState, visible, state.phase]);
  useLayoutEffect(() => control.connect(), [control]);
  useEffect(() => () => control.cancelUpload(), [control]);
  useEffect(() => () => control.disconnect(), [control]);
  if (!visible || (lifetime && !lifetime.current())) return withDeparture(null);
  const heading = (
    <h2 id={`${ids}-heading`} className={renderWorkspaceTitle ? 'sr-only' : 'text-xl font-semibold'}>
      {m.realm_appearance_heading()}
    </h2>
  );
  if (read.kind === 'hidden') {
    return withDeparture(
      state.draft ? (
        <section aria-labelledby={`${ids}-heading`} className="space-y-4">
          {heading}
          <p role="alert">{m.community_management_denied()}</p>
          <Button
            type="button"
            variant="outline"
            className={appearanceButtonClass}
            disabled={state.busy}
            onClick={() => void control.refresh()}
          >
            {m.realm_appearance_refresh()}
          </Button>
        </section>
      ) : null,
    );
  }
  if (read.kind === 'ready' && (read.snapshot.state !== 'active' || read.snapshot.realmId !== realmId))
    return withDeparture(null);
  if (read.kind !== 'ready' || !state.draft)
    return withDeparture(
      <section aria-labelledby={`${ids}-heading`} className="space-y-4">
        {heading}
        <p role="status">{m.realm_appearance_unavailable()}</p>
        <Button
          type="button"
          variant="outline"
          className={appearanceButtonClass}
          disabled={state.busy}
          onClick={() => void control.refresh()}
        >
          {m.realm_appearance_refresh()}
        </Button>
      </section>,
    );
  const { snapshot } = read;
  const retained = snapshot.canManage ? state.draft : snapshot;
  const changes = realmPresentationChanges(snapshot.presentation, retained.presentation);
  // Preserve the local intent, while current optional reads replace cached facts for the same selected source.
  const draft = {
    ...retained,
    avatar: changes.avatar ? retained.avatar : snapshot.avatar,
    banner: changes.banner ? retained.banner : snapshot.banner,
    rules: changes.rules ? retained.rules : snapshot.rules,
  };
  const selection = visibleSelection;
  const editable = control.editable() && !selection && !rulesAuthoringActive;
  const selectable = control.selectable() && !selection && !clear && !rulesAuthoringActive;
  async function resolve() {
    if (!selection || selectionRef.current?.busy || !currentSelection(selection)) return;
    const reference = realmAppearanceReference(selection.link, window.location.origin, realmId, selection.slot);
    const selected = {
      ...selection,
      generation: ++selectionGeneration.current,
      reference,
      candidate: null,
      invalid: !reference,
      unavailable: false,
      busy: Boolean(reference),
    };
    setSelection(selected);
    if (!reference) return;
    const candidate = await control.resolveSelection(reference.choice, () => currentSelection(selected));
    if (candidate === null || !currentSelection(selected)) return;
    const choice = reference.choice;
    const valid =
      choice.kind === 'rules'
        ? candidate.kind === 'rules' &&
          candidate.rules.postId === choice.postId &&
          candidate.rules.revisionId === choice.revisionId
        : (candidate.kind === 'image' &&
            candidate.image.id === choice.mediaId &&
            candidate.image.containerId === realmId &&
            Boolean(realmImageSource({ state: 'available', value: candidate.image }))) ||
          (candidate.kind === 'image-reference' &&
            candidate.mediaId === choice.mediaId &&
            candidate.realmId === realmId &&
            candidate.purpose === choice.purpose);
    setSelection({ ...selected, busy: false, candidate: valid ? candidate : null, unavailable: !valid });
  }
  function usedReference(slot: RealmImageSlot) {
    const used = usedReferences[slot];
    return used?.owner === control &&
      used.callerId === callerId &&
      used.reference.choice.kind === 'image' &&
      used.reference.choice.mediaId === draft.presentation[slot === 'avatar' ? 'avatarMediaId' : 'bannerMediaId']
      ? used.reference
      : null;
  }
  function imagePreviewPending(slot: RealmImageSlot) {
    const key = slot === 'avatar' ? 'avatarMediaId' : 'bannerMediaId';
    if (
      draft[slot].state !== 'unavailable' ||
      draft.presentation[key] === null ||
      draft.presentation[key] === snapshot.presentation[key]
    )
      return undefined;
    return usedReference(slot) ? m.realm_appearance_reference_pending() : m.realm_appearance_preview_after_save();
  }
  const linked = selection?.candidate?.kind === 'rules' ? selection.candidate.rules : null;
  const attached = snapshot.rules.value;
  const replacement = (rules: RealmRulesSummary | null) =>
    attached &&
    rules &&
    attached.title === rules.title &&
    (attached.postId !== rules.postId || attached.revisionId !== rules.revisionId)
      ? rules
      : null;
  const compareLink = replacement(linked);
  // A conflict needs a fresh read. An uncertain save still owns the original attempt.
  const compareDraft =
    changes.rules && !rulesAuthoringActive && state.phase !== 'conflict' && state.phase !== 'uncertain'
      ? replacement(draft.rules.value)
      : null;

  function referenceEditor(slot: RealmImageSlot | 'rules') {
    if (!selection || selection.slot !== slot) return null;
    return (
      <fieldset className="min-w-0 space-y-4" aria-busy={selection.busy} data-appearance-selection={slot}>
        <legend className="max-w-full font-medium [overflow-wrap:anywhere]">
          {m.realm_appearance_selection_for({ slot: appearanceLabel(slot), realm: snapshot.title })}
        </legend>
        <Field className="min-w-0">
          <FieldLabel htmlFor={ids + '-reference'}>
            {slot === 'rules' ? m.realm_appearance_rules_link() : m.realm_appearance_image_link()}
          </FieldLabel>
          <Input
            ref={referenceInput}
            id={ids + '-reference'}
            className="w-full min-w-0"
            value={selection.link}
            maxLength={2048}
            aria-invalid={selection.invalid || selection.unavailable}
            aria-describedby={
              ids +
              '-reference-help' +
              (selection.invalid || selection.unavailable ? ' ' + ids + '-reference-error' : '')
            }
            onChange={(event) =>
              setSelection({
                ...selection,
                generation: ++selectionGeneration.current,
                link: event.target.value,
                reference: null,
                candidate: null,
                busy: false,
                invalid: false,
                unavailable: false,
              })
            }
          />
          <p id={ids + '-reference-help'} className="text-sm text-muted-foreground">
            {slot === 'rules' ? m.realm_appearance_rules_link_help() : m.realm_appearance_image_link_help()}
          </p>
        </Field>
        {selection.candidate?.kind === 'image' ? (
          <ImagePreview
            key={imagePreviewKey({ state: 'available', value: selection.candidate.image })}
            image={{ state: 'available', value: selection.candidate.image }}
            title={snapshot.title}
            banner={slot === 'banner'}
          />
        ) : null}
        {selection.candidate?.kind === 'image-reference' ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.realm_appearance_reference_pending()}
          </p>
        ) : null}
        {selection.candidate?.kind === 'rules' ? (
          <>
            {compareLink && attached ? (
              <SameTitleRules current={attached} proposed={compareLink} preview />
            ) : (
              <RulesPreview rules={{ state: 'available', value: selection.candidate.rules }} />
            )}
            <p className="text-sm text-muted-foreground">{m.realm_appearance_rules_help()}</p>
          </>
        ) : null}
        {selection.candidate && selection.candidate.kind !== 'rules' && selection.reference ? (
          <a className="text-sm text-primary underline" href={selection.reference.href}>
            {m.realm_appearance_source_link()}
          </a>
        ) : null}
        {selection.invalid || selection.unavailable ? (
          <p id={ids + '-reference-error'} role="alert">
            {selection.unavailable
              ? m.realm_appearance_link_unavailable()
              : slot === 'rules'
                ? m.realm_appearance_invalid_rules_link()
                : m.realm_appearance_invalid_image_link()}
          </p>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          <Button
            type="button"
            variant="outline"
            className={appearanceButtonClass}
            disabled={selection.busy || !selection.link.trim()}
            onClick={() => void resolve()}
          >
            {m.realm_appearance_preview()}
          </Button>
          <Button
            type="button"
            className={appearanceButtonClass}
            disabled={!selection.candidate}
            onClick={() => {
              if (!selection.candidate || !currentSelection(selection)) return;
              control.choose(selection.slot, selection.candidate);
              if (selection.slot !== 'rules' && selection.reference)
                setUsedReferences((previous) => ({
                  ...previous,
                  [selection.slot]: { owner: control, callerId, reference: selection.reference! },
                }));
              closeSelection(selection);
            }}
          >
            {m.realm_appearance_use_selection()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={appearanceButtonClass}
            onClick={() => closeSelection(selection)}
          >
            {m.editor_cancel()}
          </Button>
        </div>
      </fieldset>
    );
  }
  function clearConfirmation(slot: RealmImageSlot | 'rules') {
    if (clear !== slot) return null;
    return (
      <div
        ref={clearBoundary}
        role="group"
        aria-label={m.realm_appearance_clear_confirm()}
        tabIndex={-1}
        className="min-w-0 space-y-3 rounded-xl border border-destructive p-4"
        data-clear-target={slot}
      >
        <p className="[overflow-wrap:anywhere]">
          {m.realm_appearance_clear_confirm()} ({appearanceLabel(slot)})
        </p>
        <p className="text-sm text-muted-foreground">{m.realm_appearance_clear_help()}</p>
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          <Button
            type="button"
            variant="destructive"
            className={appearanceButtonClass}
            disabled={!editable}
            onClick={() => {
              const current = control.getSnapshot().read;
              if (
                clearState?.source !== incoming.current ||
                current.kind !== 'ready' ||
                clearState.head !== current.snapshot.head
              )
                return;
              control.clear(slot);
              if (clearState) closeClear(clearState, 'selector');
            }}
          >
            {m.realm_appearance_clear()}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={appearanceButtonClass}
            onClick={() => clearState && closeClear(clearState, 'opener')}
          >
            {m.editor_cancel()}
          </Button>
        </div>
      </div>
    );
  }
  function uploadStatus(slot: RealmImageSlot) {
    return (
      <>
        {state.phase === 'uploading' && state.uploadSlot === slot ? (
          <div role="status" className="flex min-w-0 flex-wrap items-center gap-3" data-upload-target={slot}>
            <p>{m.realm_appearance_uploading()}</p>
            <Button type="button" variant="outline" className={appearanceButtonClass} onClick={control.cancelUpload}>
              {m.editor_cancel()}
            </Button>
          </div>
        ) : null}
        {state.pendingUpload?.slot === slot && state.phase !== 'uploading' ? (
          <div role="status" className="min-w-0 space-y-2" data-upload-target={slot}>
            <p>{m.realm_appearance_upload_pending()}</p>
            <div className="flex min-w-0 flex-wrap items-start gap-2">
              <Button
                type="button"
                variant="outline"
                className={appearanceButtonClass}
                disabled={state.busy}
                onClick={() => void control.upload(slot)}
              >
                {m.realm_appearance_retry_upload()}
              </Button>
              <Button type="button" variant="ghost" className={appearanceButtonClass} onClick={control.cancelUpload}>
                {m.editor_cancel()}
              </Button>
            </div>
          </div>
        ) : null}
      </>
    );
  }
  function slotHeader(slot: RealmImageSlot | 'rules', change: string | null, canClear: boolean) {
    const headingId = ids + '-' + slot + '-heading';
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-14 flex-wrap items-center gap-x-3">
          <h3 id={headingId} className="font-semibold">
            {appearanceLabel(slot)}
          </h3>
          {change && snapshot.canManage && (
            <>
              <span className="text-sm text-muted-foreground">{change}</span>
              <Button
                type="button"
                className="ui-control-sm"
                size="sm"
                variant="ghost"
                aria-describedby={headingId}
                disabled={!editable || Boolean(clear)}
                onClick={() => {
                  control.undo(slot);
                  selectionTriggers.current[slot]?.focus();
                }}
              >
                <Undo2Icon aria-hidden />
                {m.editor_undo()}
              </Button>
            </>
          )}
        </div>
        {snapshot.canManage && (
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            {slot !== 'rules' && (
              <ImageUpload
                describedBy={headingId}
                label={appearanceLabel(slot)}
                disabled={!selectable}
                onFile={(file) => void control.upload(slot, file)}
              />
            )}
            <Button
              type="button"
              ref={(element) => {
                selectionTriggers.current[slot] = element;
              }}
              variant="outline"
              size="sm"
              className="ui-control-sm shrink px-2 sm:px-3"
              aria-describedby={headingId}
              disabled={!selectable}
              onClick={() => openSelection(slot)}
            >
              {slot !== 'rules' && <Link2Icon aria-hidden className="hidden sm:block" />}
              {slot === 'rules' ? m.realm_appearance_select_rules() : m.realm_appearance_from_link()}
            </Button>
            {canClear && (
              <Button
                type="button"
                ref={(element) => {
                  clearTriggers.current[slot] = element;
                }}
                variant="ghost"
                size="sm"
                className="ui-control-sm px-2 sm:px-3"
                aria-describedby={headingId}
                disabled={!selectable}
                onClick={() => setClear(slot)}
              >
                {m.realm_appearance_clear()}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  function renderImageSlot(slot: RealmImageSlot) {
    const reference = usedReference(slot);
    const key = slot === 'avatar' ? 'avatarMediaId' : 'bannerMediaId';
    const changed = changes[slot];
    const canClear = draft.presentation[key] || state.pendingUpload?.slot === slot || state.uploadSlot === slot;
    return (
      <div
        key={slot}
        role="group"
        aria-labelledby={ids + '-' + slot + '-heading'}
        className="min-w-0 space-y-3 border-t py-3"
        data-appearance-slot={slot}
      >
        {slotHeader(
          slot,
          changed ? (draft.presentation[key] ? m.realm_appearance_unsaved() : m.realm_appearance_no_image()) : null,
          Boolean(canClear),
        )}
        {changed && reference && (
          <a
            className="text-sm text-primary underline"
            href={reference.href}
            aria-describedby={ids + '-' + slot + '-heading'}
          >
            {m.realm_appearance_source_link()}
          </a>
        )}
        {referenceEditor(slot)}
        {clearConfirmation(slot)}
        {uploadStatus(slot)}
      </div>
    );
  }
  const rulesChanged = changes.rules;
  function renderRulesSlot() {
    return (
      <div
        ref={rulesGroup}
        tabIndex={-1}
        role="group"
        aria-labelledby={ids + '-rules-heading'}
        className="min-w-0 space-y-3 border-t pt-3"
        data-appearance-slot="rules"
      >
        {slotHeader('rules', rulesChanged ? m.realm_appearance_unsaved() : null, Boolean(draft.presentation.rules))}
        {compareLink && compareDraft && attached ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
            {m.realm_appearance_draft()}
            <ResourceIdentifier
              label={m.realm_rules_authoring_revision()}
              value={compareDraft.revisionId}
              peers={[compareLink.revisionId, attached.revisionId]}
            />
          </div>
        ) : compareDraft && attached ? (
          <SameTitleRules current={attached} proposed={compareDraft} preview={false} />
        ) : rulesChanged || !compareLink ? (
          <RulesPreview rules={draft.rules} />
        ) : null}
        {referenceEditor('rules')}
        {clearConfirmation('rules')}
      </div>
    );
  }
  const hasDraftWork = realmAppearanceHasUnsavedChanges(state, departureBaseline);
  const conflict = snapshot.canManage && !rulesAuthoringActive && state.phase === 'conflict';
  const uncertain = snapshot.canManage && !rulesAuthoringActive && state.phase === 'uncertain';
  const reviewing = (conflict || uncertain) && state.reviewed;
  return withDeparture(
    <section aria-labelledby={ids + '-heading'} className="space-y-6" data-appearance-workspace>
      {heading}
      {!snapshot.canManage ? <p className="text-sm text-muted-foreground">{m.realm_appearance_readonly()}</p> : null}
      {reviewing ? (
        <>
          <p dir="auto" className="wrap-anywhere text-xl font-semibold tracking-tight sm:text-3xl">
            {renderWorkspaceTitle?.(snapshot.title) ?? snapshot.title}
          </p>
          <ConflictReview
            key={snapshot.head}
            current={snapshot}
            draft={draft}
            pending={imagePreviewPending}
            onChoose={
              conflict
                ? (resetDraft, slot) => {
                    if (control.getSnapshot() !== state || read !== state.read || state.busy) return;
                    returnAfterReview.current = slot;
                    control.reviewConflict({ resetDraft });
                  }
                : undefined
            }
          />
        </>
      ) : (
        <>
          <IdentityPreview title={snapshot.title} images={draft} pending={imagePreviewPending}>
            {renderWorkspaceTitle?.(snapshot.title)}
          </IdentityPreview>
          <div className="min-w-0">
            {snapshot.canManage && renderImageSlot('avatar')}
            {snapshot.canManage && renderImageSlot('banner')}
            {renderRulesSlot()}
          </div>
        </>
      )}
      <div className="min-w-0 space-y-4 empty:hidden" data-appearance-save data-dirty={hasDraftWork}>
        {uncertain ? (
          <div role="alert" className="min-w-0 space-y-2">
            <p>{m.realm_appearance_uncertain()}</p>
            {checking || state.busy ? (
              <p role="status">{m.rw_realm_checking()}</p>
            ) : (
              <Button
                type="button"
                className={appearanceButtonClass}
                disabled={state.busy}
                onClick={() => void control.save()}
              >
                {m.realm_appearance_retry()}
              </Button>
            )}
          </div>
        ) : null}
        {conflict && !state.reviewed ? (
          <section
            role="alert"
            aria-labelledby={ids + '-conflict-heading'}
            className="min-w-0 space-y-3 rounded-xl border border-destructive p-4"
            data-conflict-review
          >
            <h4 id={ids + '-conflict-heading'} className="font-medium">
              {m.realm_appearance_conflict()}
            </h4>
            {checking || state.busy ? (
              <p role="status">{m.rw_realm_checking()}</p>
            ) : (
              <Button
                type="button"
                variant="outline"
                className={appearanceButtonClass}
                disabled={state.busy}
                onClick={() => void control.refresh()}
              >
                {m.realm_appearance_refresh()}
              </Button>
            )}
          </section>
        ) : null}
        {state.notice !== 'none' ? <p role="alert">{m.realm_appearance_selection_unavailable()}</p> : null}
        {state.phase === 'saved' ? <p role="status">{m.realm_appearance_saved()}</p> : null}
        {snapshot.canManage && hasDraftWork && state.phase !== 'uncertain' && state.phase !== 'conflict' ? (
          <Button
            type="button"
            className={appearanceButtonClass}
            disabled={!editable || Boolean(clear)}
            onClick={() => void control.save()}
          >
            {state.phase === 'saving' ? m.realm_appearance_saving() : m.realm_appearance_save()}
          </Button>
        ) : null}
      </div>
      {snapshot.canManage && adapter.prepareRules && (
        <div className="min-w-0" hidden={reviewing} data-rules-authoring-owner>
          <RealmRulesAuthoringPanel
            active={active}
            selectionChanged={rulesChanged && !compareDraft}
            comparedRules={compareLink ?? compareDraft}
            settingsPending={hasDraftWork || !control.editable() || Boolean(selection || clear)}
            realmId={realmId}
            snapshot={snapshot}
            state={state}
            adapter={adapter}
            control={control}
            {...(lifetime ? { lifetime } : {})}
            onAttached={() => rulesGroup.current?.focus()}
            onModeChange={(active) => setRulesAuthoringActive(active)}
          />
        </div>
      )}
    </section>,
  );
}
