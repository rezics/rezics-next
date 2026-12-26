import { ArrowLeftIcon, ChevronRightIcon, LoaderCircleIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';

const useClientLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

export const reportDialogLabels = {
  title: 'Report this content',
  description: 'Choose the reason that best explains your report.',
  reasons: 'Why are you reporting this?',
  realmRule: 'Breaks a community rule',
  otherReasons: 'Other reasons',
  ruleLabel: 'Which rule?',
  offTopic: 'Off topic',
  offTopicDescription: 'This content does not belong in this discussion.',
  inappropriate: 'Inappropriate',
  inappropriateDescription: 'This content is harmful or unsuitable.',
  spam: 'Spam',
  spamDescription: 'This content is repetitive or promotional.',
  illegal: 'Illegal activity',
  illegalDescription: 'This content may break the law.',
  other: 'Other',
  otherDescription: 'The issue does not fit the options above.',
  details: 'Additional details',
  detailsRequiredHint: 'Required for illegal activity and other reports.',
  characterCount: 'Character count',
  characterCountText: '{count} of {max} characters',
  verification: 'Verification',
  submit: 'Submit report',
  submitting: 'Submitting report',
  cancel: 'Cancel',
  success: 'Thank you for your report.',
  successDescription: 'Our moderation team will review it.',
  failure: 'Your report could not be submitted.',
} as const;

export type ReportDialogLabels = { readonly [K in keyof typeof reportDialogLabels]: string };

type GeneralReportReason = 'off_topic' | 'inappropriate' | 'spam' | 'illegal' | 'other';
export type ReportReason = GeneralReportReason | 'realm_rule';

export type ReportRules =
  | { state: 'notice'; content: ReactNode }
  | {
      state: 'available';
      postId: string;
      revisionId: string;
      sections: readonly { blockId: string; title: string; description: string }[];
      source?: ReactNode;
    };

type RuleRef = { postId: string; revisionId: string; blockId: string };
export type ReportSubmission =
  | { reason: GeneralReportReason; details: string; ruleRef?: never }
  | { reason: 'realm_rule'; details: string; ruleRef: RuleRef };

export interface ReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (report: ReportSubmission) => Promise<void>;
  verified: boolean;
  verification?: ReactNode;
  maxDetails?: number;
  fixedReason?: GeneralReportReason;
  rules?: ReportRules | undefined;
  labels?: Partial<ReportDialogLabels>;
  finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
}

const reasons: {
  value: GeneralReportReason;
  label: keyof ReportDialogLabels;
  description: keyof ReportDialogLabels;
}[] = [
  { value: 'off_topic', label: 'offTopic', description: 'offTopicDescription' },
  { value: 'inappropriate', label: 'inappropriate', description: 'inappropriateDescription' },
  { value: 'spam', label: 'spam', description: 'spamDescription' },
  { value: 'illegal', label: 'illegal', description: 'illegalDescription' },
  { value: 'other', label: 'other', description: 'otherDescription' },
];

/**
 * A focused report form. shadcn has no report form; this composes `dialog`, `radio-group`, `field` and `textarea`.
 * The host supplies the verification widget and its verified state.
 */
export function ReportDialog({
  open,
  onOpenChange,
  onSubmit,
  verified,
  verification,
  maxDetails = 2000,
  fixedReason,
  rules,
  labels: labelOverrides,
  finalFocus,
}: ReportDialogProps) {
  const labels = { ...reportDialogLabels, ...labelOverrides };
  const detailsLimit = Number.isFinite(maxDetails) && maxDetails >= 0 ? Math.floor(maxDetails) : 2000;
  const [selectedReason, setSelectedReason] = useState<ReportReason | ''>('');
  const options = !fixedReason && rules?.state === 'available' && rules.sections.length ? rules : undefined;
  const reason = fixedReason ?? (selectedReason === 'realm_rule' && !options ? '' : selectedReason);
  const [rule, setRule] = useState<RuleRef>();
  const choosingRule = reason === 'realm_rule' && !!options;
  const selectedRule =
    reason === 'realm_rule' &&
    options &&
    rule &&
    rule.postId === options.postId &&
    rule.revisionId === options.revisionId
      ? options.sections.find((section) => section.blockId === rule.blockId)
      : undefined;
  const [details, setDetails] = useState('');
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [failure, setFailure] = useState('');
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incarnation = useRef(0);
  const mounted = useRef(false);
  const openRef = useRef(open);
  const pendingRef = useRef(false);
  const successRef = useRef(false);
  const operationRef = useRef<object | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const failureLabelRef = useRef(labels.failure);
  const id = useId().replaceAll(':', '');
  const requiresDetails = reason === 'illegal' || reason === 'other';
  const hasRequiredDetails = !requiresDetails || details.trim().length > 0;
  const withinDetailsLimit = details.length <= detailsLimit;
  const canSubmit =
    Boolean(reason) &&
    (reason !== 'realm_rule' || !!selectedRule) &&
    verified &&
    hasRequiredDetails &&
    withinDetailsLimit &&
    !pending &&
    !success;
  useClientLayoutEffect(() => {
    setRule(undefined);
  }, [options?.postId, options?.revisionId]);

  const detailsId = `${id}-details`;
  const detailsLabelId = `${id}-details-label`;
  const detailsHintId = `${id}-details-hint`;
  const characterCountId = `${id}-character-count`;
  const reasonsLabelId = `${id}-reasons-label`;

  useClientLayoutEffect(() => {
    onOpenChangeRef.current = onOpenChange;
    failureLabelRef.current = labels.failure;
  });

  useClientLayoutEffect(() => {
    mounted.current = true;
    openRef.current = open;
    incarnation.current += 1;
    operationRef.current = null;
    pendingRef.current = false;
    successRef.current = false;

    if (open) {
      setSelectedReason('');
      setRule(undefined);
      setDetails('');
      setPending(false);
      setSuccess(false);
      setFailure('');
    }

    return () => {
      mounted.current = false;
      openRef.current = false;
      incarnation.current += 1;
      operationRef.current = null;
      pendingRef.current = false;
      successRef.current = false;
      if (closeTimer.current !== null) {
        clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
    };
  }, [open]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!openRef.current || !mounted.current || pendingRef.current || successRef.current || !reason || !canSubmit)
      return;

    const operation = {};
    const operationIncarnation = incarnation.current;
    operationRef.current = operation;
    pendingRef.current = true;
    setPending(true);
    setFailure('');
    const isCurrent = () =>
      mounted.current &&
      openRef.current &&
      incarnation.current === operationIncarnation &&
      operationRef.current === operation;

    try {
      if (reason === 'realm_rule') {
        if (!selectedRule || !rule) return;
        await onSubmit({ reason, details, ruleRef: rule });
      } else {
        await onSubmit({ reason, details });
      }
      if (!isCurrent()) return;

      successRef.current = true;
      setSuccess(true);
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null;
        if (mounted.current && openRef.current && incarnation.current === operationIncarnation && successRef.current)
          onOpenChangeRef.current(false);
      }, 900);
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      setFailure(message || failureLabelRef.current);
    } finally {
      if (isCurrent()) {
        operationRef.current = null;
        pendingRef.current = false;
        setPending(false);
      }
    }
  };

  const updateDetails = (value: string) => {
    setDetails(value);
    setFailure('');
  };

  return (
    <Dialog
      onOpenChange={(next, details) => {
        // A report in flight finishes before the dialog may close.
        if (!next && pendingRef.current) details.cancel();
        else onOpenChangeRef.current(next);
      }}
      open={open}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto p-4 sm:max-w-lg sm:p-6"
        finalFocus={finalFocus}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.description}</DialogDescription>
        </DialogHeader>
        {success ? (
          <div aria-label={labels.success} className="grid min-w-0 gap-1 [overflow-wrap:anywhere]" role="status">
            <p className="font-medium">{labels.success}</p>
            <p className="text-muted-foreground text-sm">{labels.successDescription}</p>
          </div>
        ) : (
          <form className="grid min-w-0 gap-3" onSubmit={submit}>
            {fixedReason === undefined && (
              <FormSection aria-labelledby={reasonsLabelId} className="gap-2 sm:gap-2">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
                  <h2 className="text-sm font-semibold" id={reasonsLabelId}>
                    {choosingRule ? labels.ruleLabel : labels.reasons}
                  </h2>
                  {options ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      className="ui-control h-auto max-w-full whitespace-normal text-start"
                      onClick={() => {
                        setSelectedReason(choosingRule ? '' : 'realm_rule');
                        setRule(undefined);
                        setFailure('');
                      }}
                    >
                      {choosingRule ? (
                        <>
                          <ArrowLeftIcon aria-hidden="true" className="rtl:rotate-180" />
                          {labels.otherReasons}
                        </>
                      ) : (
                        <>
                          {labels.realmRule}
                          <ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" />
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
                {rules?.state === 'notice' ? rules.content : null}
                <RadioGroup
                  key={choosingRule ? options.revisionId : 'general'}
                  aria-labelledby={reasonsLabelId}
                  className={
                    choosingRule
                      ? 'max-h-[29dvh] min-w-0 auto-rows-max gap-1 overflow-y-auto sm:max-h-[36dvh]'
                      : 'gap-1'
                  }
                  disabled={pending}
                  name={choosingRule ? 'report-rule' : 'report-reason'}
                  onValueChange={(next) => {
                    if (choosingRule) {
                      if (typeof next !== 'string' || !options.sections.some((item) => item.blockId === next)) return;
                      setRule({ postId: options.postId, revisionId: options.revisionId, blockId: next });
                    } else {
                      const choice = reasons.find((item) => item.value === next);
                      if (!choice) return;
                      setSelectedReason(choice.value);
                    }
                    setFailure('');
                  }}
                  value={choosingRule ? (selectedRule?.blockId ?? '') : reason}
                >
                  {choosingRule
                    ? options.sections.map(({ blockId, title, description }, index) => (
                        <ReportChoice
                          key={blockId}
                          id={`${id}-rule-${index}`}
                          value={blockId}
                          label={`${index + 1}. ${title}`}
                          description={description}
                        />
                      ))
                    : reasons.map(({ value, label, description }) => (
                        <ReportChoice
                          key={value}
                          id={`${id}-reason-${value}`}
                          value={value}
                          label={labels[label]}
                          description={labels[description]}
                        />
                      ))}
                </RadioGroup>
                {choosingRule ? options.source : null}
              </FormSection>
            )}

            <FormSection aria-labelledby={detailsLabelId} className="gap-2 sm:gap-2">
              <FieldLabel htmlFor={detailsId} id={detailsLabelId}>
                {labels.details}
                {requiresDetails ? <span aria-hidden="true"> *</span> : null}
              </FieldLabel>
              <Textarea
                aria-describedby={choosingRule ? characterCountId : `${detailsHintId} ${characterCountId}`}
                aria-required={requiresDetails}
                className="min-h-20 resize-y"
                disabled={pending}
                id={detailsId}
                maxLength={detailsLimit}
                onChange={(event) => updateDetails(event.currentTarget.value)}
                required={requiresDetails}
                value={details}
              />
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                {!choosingRule ? (
                  <FieldDescription id={detailsHintId} className="grow">
                    {labels.detailsRequiredHint}
                  </FieldDescription>
                ) : null}
                <p
                  aria-label={labels.characterCount}
                  aria-live="polite"
                  className="ms-auto text-end text-sm text-muted-foreground tabular-nums"
                  id={characterCountId}
                  role="status"
                >
                  {labels.characterCountText
                    .replace('{count}', String(details.length))
                    .replace('{max}', String(detailsLimit))}
                </p>
              </div>
            </FormSection>

            {verification ? (
              <div
                aria-label={labels.verification}
                className="min-w-0 overflow-x-auto py-1"
                data-slot="report-verification"
                role="group"
              >
                {verification}
              </div>
            ) : null}
            {pending ? (
              <p aria-live="polite" className="sr-only" role="status">
                {labels.submitting}
              </p>
            ) : null}
            {failure ? (
              <p
                className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]"
                role="alert"
              >
                {failure}
              </p>
            ) : null}
            <FormActions className="justify-end gap-2">
              <DialogClose render={<Button className="ui-control" disabled={pending} variant="outline" />}>
                {labels.cancel}
              </DialogClose>
              <Button aria-busy={pending} className="ui-control-lg" size="lg" disabled={!canSubmit} type="submit">
                {pending ? <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" /> : null}
                {labels.submit}
              </Button>
            </FormActions>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReportChoice({
  id,
  value,
  label,
  description,
}: {
  id: string;
  value: string;
  label: string;
  description: string;
}) {
  return (
    <Field
      orientation="horizontal"
      onFocus={(event) => {
        // Keyboard navigation should reveal the explanation along with the radio button.
        if (event.target.matches(':focus-visible')) event.currentTarget.scrollIntoView({ block: 'nearest' });
      }}
      className="min-h-11 min-w-0 items-start gap-3 rounded-lg border border-transparent px-2 py-1.5 has-data-checked:border-border has-data-checked:bg-muted"
    >
      <RadioGroupItem
        aria-describedby={description ? `${id}-description` : undefined}
        aria-labelledby={`${id}-label`}
        className="mt-0.5"
        id={id}
        value={value}
      />
      <FieldLabel htmlFor={id} className="min-w-0 flex-1 cursor-pointer flex-col items-stretch gap-1 wrap-anywhere">
        <span dir="auto" id={`${id}-label`}>
          {label}
        </span>
        {description ? (
          <span
            dir="auto"
            id={`${id}-description`}
            className="whitespace-pre-line font-normal leading-normal text-muted-foreground"
          >
            {description}
          </span>
        ) : null}
      </FieldLabel>
    </Field>
  );
}
