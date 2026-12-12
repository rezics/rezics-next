import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { AchievementWindow } from './achievement-date';
import {
  achievementDefinitionStateLabel,
  type AchievementCorrectionInput,
  type AchievementDefinitionPin,
  type AchievementDraftInput,
  type AchievementOperatorDefinition,
  type AchievementPreviewInput,
  type AchievementRequirement,
  type AchievementVersionComparison,
  type AchievementVersionComparisonInput,
} from './contracts';
import { AchievementDefinitionDraft } from './definition-draft';
import { AchievementRequirements } from './requirements';
import { AchievementDefinitionComparison } from './definition-comparison';

export type AchievementOperatorPageProps = Readonly<{
  definitions: readonly AchievementOperatorDefinition[];
  onPreview: (input: AchievementPreviewInput) => Promise<readonly AchievementRequirement[]>;
  onCompare?: (input: AchievementVersionComparisonInput, signal: AbortSignal) => Promise<AchievementVersionComparison>;
  onPublish: (input: AchievementDefinitionPin) => Promise<void>;
  onRetire: (input: AchievementDefinitionPin) => Promise<void>;
  onCorrect: (input: AchievementCorrectionInput) => Promise<void>;
  onCreateDraft?: (input: AchievementDraftInput) => Promise<void>;
  navigation?: ReactNode;
}>;

type Preview = AchievementDefinitionPin & Readonly<{ requirements: readonly AchievementRequirement[] }>;

export function AchievementOperatorPage({
  definitions,
  onPreview,
  onCompare,
  onPublish,
  onRetire,
  onCorrect,
  onCreateDraft,
  navigation,
}: AchievementOperatorPageProps) {
  const id = useId();
  const [accountId, setAccountId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<{ key: string; title: string }>();
  const correctionKey = correctionTarget?.key ?? '';
  const [correctionStatus, setCorrectionStatus] = useState<AchievementCorrectionInput['status']>('revoked');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);
  const submittedCorrection = useRef<AchievementCorrectionInput | null>(null);

  const targetAccount = accountId.trim();
  const correctionKeys = new Map<string, string>();
  for (const definition of definitions) {
    if (definition.state !== 'draft') correctionKeys.set(definition.key, definition.title);
  }

  if (correctionTarget && !correctionKeys.has(correctionTarget.key))
    correctionKeys.set(correctionTarget.key, correctionTarget.title);

  async function run(action: () => Promise<void>, failure: string, success?: string) {
    setPending(true);
    setFeedback(null);
    try {
      await action();
      if (success) setFeedback({ text: success, failed: false });
      return true;
    } catch {
      setFeedback({ text: failure, failed: true });
      return false;
    } finally {
      setPending(false);
    }
  }

  function previewVersion(pin: AchievementDefinitionPin) {
    setPreview(null);
    void run(async () => {
      const requirements = await onPreview({ ...pin, accountId: targetAccount });
      setPreview({ ...pin, requirements });
    }, 'Couldn’t preview this version. Try again.');
  }

  function correct(event: FormEvent) {
    event.preventDefault();
    const explanation = reason.trim();
    if (!targetAccount || !correctionKey || !explanation) return;
    const last = submittedCorrection.current;
    const sameCorrection =
      last?.accountId === targetAccount &&
      last.key === correctionKey &&
      last.status === correctionStatus &&
      last.reason === explanation;
    const input: AchievementCorrectionInput = {
      key: correctionKey,
      accountId: targetAccount,
      status: correctionStatus,
      reason: explanation,
      idempotencyKey: sameCorrection ? last.idempotencyKey : crypto.randomUUID(),
    };
    submittedCorrection.current = input;
    void run(
      async () => {
        await onCorrect(input);
        submittedCorrection.current = null;
        setReason('');
      },
      'Couldn’t record the correction. Try again.',
      'Correction recorded.',
    );
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 id={`${id}-heading`} tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        Achievement administration
      </h1>

      {onCompare && <AchievementDefinitionComparison compare={onCompare} />}

      <div className="mt-5 grid max-w-md gap-1.5">
        <label className="text-sm font-medium" htmlFor={`${id}-account`}>
          Account ID for preview or correction
        </label>
        <Input
          autoComplete="off"
          id={`${id}-account`}
          disabled={pending}
          onChange={(event) => {
            setAccountId(event.target.value);
            setPreview(null);
          }}
          value={accountId}
        />
      </div>

      <div className="mt-3 text-sm">
        {pending && (
          <p className="text-muted-foreground" role="status">
            Working…
          </p>
        )}
        {feedback && (
          <p
            className={feedback.failed ? 'text-destructive' : 'text-muted-foreground'}
            role={feedback.failed ? 'alert' : 'status'}
          >
            {feedback.text}
          </p>
        )}
      </div>

      <div className="mt-5">
        <h2 className="text-lg font-semibold">Definition versions</h2>
        {definitions.length ? (
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {definitions.map(({ key, version, title, description, state, hidden, activeWindow }) => {
              const pin = { key, version };
              const previewed = preview?.key === key && preview.version === version;
              return (
                <li className="grid gap-3 py-4" key={`${key}:${version}`}>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium [overflow-wrap:anywhere]">{title}</h3>
                      <Badge variant="secondary">{achievementDefinitionStateLabel[state]}</Badge>
                      {hidden && <Badge variant="outline">Hidden</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      Version {version} · {key}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{description}</p>
                    {activeWindow && <AchievementWindow {...activeWindow} />}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      className="ui-control"
                      aria-label={`Preview ${title} version ${version}`}
                      disabled={pending || !targetAccount}
                      onClick={() => previewVersion(pin)}
                      variant="outline"
                    >
                      Preview
                    </Button>
                    {state === 'draft' && (
                      <Button
                        className="ui-control"
                        aria-label={`Publish ${title} version ${version}`}
                        disabled={pending}
                        onClick={() =>
                          void run(
                            () => onPublish(pin),
                            'Couldn’t publish this version. Try again.',
                            'Definition version published.',
                          )
                        }
                      >
                        Publish
                      </Button>
                    )}
                    {state === 'published' && (
                      <Button
                        className="ui-control"
                        aria-label={`Retire ${title} version ${version}`}
                        disabled={pending}
                        onClick={() =>
                          void run(
                            () => onRetire(pin),
                            'Couldn’t retire this version. Try again.',
                            'Definition version retired.',
                          )
                        }
                        variant="outline"
                      >
                        Retire
                      </Button>
                    )}
                  </div>
                  {previewed && (
                    <div className="max-w-md rounded-lg bg-muted/40 p-4">
                      <h4 className="text-sm font-medium">Qualification preview</h4>
                      <p className="mb-2 text-sm text-muted-foreground">
                        {preview.requirements.every(({ count, required }) => count >= required)
                          ? 'This account meets the contribution requirements.'
                          : 'This account has contribution requirements outstanding.'}
                      </p>
                      <AchievementRequirements requirements={preview.requirements} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No definition versions are available.</p>
        )}
        {navigation}
      </div>

      {onCreateDraft && (
        <AchievementDefinitionDraft
          disabled={pending}
          onSave={(input) => run(() => onCreateDraft(input), 'Couldn’t save the draft. Try again.', 'Draft saved.')}
        />
      )}

      {correctionKeys.size > 0 && (
        <form className="mt-7" onSubmit={correct}>
          <fieldset className="grid max-w-md gap-3" disabled={pending}>
            <legend className="mb-3 text-lg font-semibold">Correct an earned achievement</legend>
            <label className="grid gap-1.5 text-sm font-medium">
              Achievement
              <NativeSelect
                className="w-full"
                onChange={(event) => {
                  const key = event.target.value;
                  const title = correctionKeys.get(key);
                  setCorrectionTarget(title ? { key, title } : undefined);
                }}
                required
                value={correctionKey}
              >
                <NativeSelectOption value="">Choose an achievement</NativeSelectOption>
                {[...correctionKeys].map(([key, title]) => (
                  <NativeSelectOption key={key} value={key}>
                    {title} · {key}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Correction
              <NativeSelect
                className="w-full"
                onChange={(event) => setCorrectionStatus(event.target.value === 'restored' ? 'restored' : 'revoked')}
                value={correctionStatus}
              >
                <NativeSelectOption value="revoked">Revoke</NativeSelectOption>
                <NativeSelectOption value="restored">Restore</NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Reason shown to the recipient
              <Textarea maxLength={500} onChange={(event) => setReason(event.target.value)} required value={reason} />
            </label>
            <Button
              className="ui-control w-fit"
              disabled={pending || !targetAccount || !correctionKey || !reason.trim()}
              type="submit"
            >
              Record correction
            </Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
