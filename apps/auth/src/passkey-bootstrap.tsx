import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/browser';
import { registrationAcknowledgement, registrationAccountId } from '@rezics/auth-contract';
import { useLayoutEffect, useRef, useState } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { AuthButton as Button } from './button';
import { AuthActions, AuthNotice, AuthTaskSection } from './auth-task-view';
import { ErrorAlert } from './alert';
import { authPostBounded } from './api';
import { createApprover, commitReplacement, type Enrollment } from './installation';
import { generateRecoveryKey, RecoveryKit } from './recovery-kit';
import { m } from './paraglide/messages.js';

type Options = {
  account_id: string;
  registration: PublicKeyCredentialCreationOptionsJSON;
  exercise: PublicKeyCredentialRequestOptionsJSON;
  approval: string;
};
const challenge = (value: unknown) => typeof value === 'string' && /^[\w-]{43}$/.test(value);
function options(value: unknown): Options {
  const o = value as Options;
  if (
    !registrationAccountId(o?.account_id) ||
    !challenge(o.approval) ||
    o.registration?.rp?.id !== 'rezics.com' ||
    !challenge(o.registration.challenge) ||
    o.registration.authenticatorSelection?.userVerification !== 'required' ||
    o.registration.authenticatorSelection.residentKey !== 'required' ||
    o.exercise?.rpId !== 'rezics.com' ||
    o.exercise.userVerification !== 'required' ||
    !challenge(o.exercise.challenge) ||
    o.exercise.allowCredentials?.length
  )
    throw new Error();
  return o;
}

export async function accountCommand(path: string, body: unknown, signal?: AbortSignal) {
  const response = await authPostBounded(path, body, 32768, signal);
  if (!response.ok || !response.body || typeof response.body !== 'object' || Array.isArray(response.body))
    throw new Error('Account command unavailable');
  return response.body as Record<string, unknown>;
}

type Credentials =
  | { registration_id: string; email: string; code: string }
  | { email: string; key: string; ticket: string; attempt_id: string };
type Step =
  | { kind: 'kit'; options: Options; credentials: Credentials; key: string }
  | { kind: 'create'; options: Options; credentials: Credentials; key: string }
  | {
      kind: 'exercise';
      options: Options;
      credentials: Credentials;
      key: string;
      registration: RegistrationResponseJSON;
    }
  | {
      kind: 'approve';
      options: Options;
      credentials: Credentials;
      key: string;
      registration: RegistrationResponseJSON;
      exercise: AuthenticationResponseJSON;
    }
  | {
      kind: 'finish';
      options: Options;
      credentials: Credentials;
      key: string;
      registration: RegistrationResponseJSON;
      exercise: AuthenticationResponseJSON;
      enrollment: Enrollment;
    };
type Proof =
  | { stage: 'mail'; attempt_id: string }
  | { stage: 'hardware'; attempt_id: string; options: PublicKeyCredentialRequestOptionsJSON };

export function PasskeyBootstrap({
  signup,
  login,
  cancel,
  done,
  onWorkChange,
}: {
  signup?: { registration_id: string; email: string };
  login: string;
  cancel: () => void;
  done?: () => void;
  onWorkChange?: (active: boolean) => void;
}) {
  const [step, setStep] = useState<Step | null>(null);
  const [proof, setProof] = useState<Proof | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const owner = useRef<AbortController | null>(null);
  const active = !completed && !ready && Boolean(pending || step || proof || email.trim() || key || code);
  useLayoutEffect(() => {
    onWorkChange?.(active);
    return () => onWorkChange?.(false);
  }, [active, onWorkChange]);
  useLayoutEffect(() => {
    const retire = () => {
      owner.current?.abort();
      owner.current = null;
      setKey('');
      setCode('');
      setEmail('');
      setStep(null);
      setProof(null);
      setPending(false);
    };
    window.addEventListener('pagehide', retire);
    return () => {
      owner.current?.abort();
      window.removeEventListener('pagehide', retire);
    };
  }, []);

  function run(work: (signal: AbortSignal) => Promise<void>) {
    if (owner.current) return;
    const request = new AbortController();
    owner.current = request;
    setFailed(false);
    setPending(true);
    void work(request.signal)
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (owner.current === request) {
          owner.current = null;
          setPending(false);
        }
      });
  }

  async function advance(signal: AbortSignal) {
    if (step) {
      const o = step.options;
      if (step.kind === 'create') {
        const registration = await startRegistration({ optionsJSON: o.registration });
        signal.throwIfAborted();
        setStep({ ...step, registration, kind: 'exercise' });
      } else if (step.kind === 'exercise') {
        const exercise = await startAuthentication({ optionsJSON: o.exercise });
        signal.throwIfAborted();
        if (exercise.id !== step.registration.id) throw new Error();
        setStep({ ...step, exercise, kind: 'approve' });
      } else if (step.kind === 'approve') {
        const enrollment = await createApprover(o.account_id, o.approval, !signup);
        signal.throwIfAborted();
        setStep({ ...step, enrollment, kind: 'finish' });
      } else if (step.kind === 'finish') {
        const result = await accountCommand(
          signup ? '/signup/passkey/finish' : '/recovery/passkey/finish',
          {
            ...step.credentials,
            new_key: step.key,
            registration: step.registration,
            exercise: step.exercise,
            enrollment: step.enrollment,
          },
          signal,
        );
        signal.throwIfAborted();
        if (signup) {
          if (!registrationAcknowledgement(result) || result.accountId !== o.account_id) throw new Error();
        } else {
          if (result.recovered !== true) throw new Error();
          await commitReplacement(o.account_id, step.enrollment);
          signal.throwIfAborted();
        }
        setStep(null);
        setKey('');
        setCode('');
        setEmail('');
        setCompleted(true);
        done?.();
      }
      return;
    }
    if (signup) {
      const credentials = { ...signup, code };
      const result = await accountCommand('/signup/passkey/options', credentials, signal);
      signal.throwIfAborted();
      setStep({ kind: 'kit', key: generateRecoveryKey(), options: options(result), credentials });
      setCode('');
      return;
    }
    const answer = proof?.stage === 'hardware' ? await startAuthentication({ optionsJSON: proof.options }) : code;
    signal.throwIfAborted();
    const response = await accountCommand(
      proof ? '/recovery/passkey/prove' : '/recovery/passkey/start',
      proof ? { email, key, attempt_id: proof.attempt_id, proof: answer } : { email, key },
      signal,
    );
    signal.throwIfAborted();
    if (
      response.stage === 'waiting' &&
      typeof response.ready_at === 'string' &&
      Number.isFinite(Date.parse(response.ready_at))
    ) {
      setReady(response.ready_at);
      setKey('');
      setEmail('');
      setProof(null);
    } else if (
      proof &&
      response.stage === 'replace' &&
      typeof response.ticket === 'string' &&
      challenge(response.ticket)
    ) {
      setStep({
        kind: 'kit',
        key: generateRecoveryKey(),
        options: options(response.options),
        credentials: { email, key, attempt_id: proof.attempt_id, ticket: response.ticket },
      });
      setProof(null);
      setKey('');
      setEmail('');
    } else if (
      !proof &&
      (response.stage === 'mail' || response.stage === 'hardware') &&
      typeof response.attempt_id === 'string'
    ) {
      const next = response as Proof;
      if (
        next.stage === 'hardware' &&
        (next.options?.rpId !== 'rezics.com' ||
          next.options.userVerification !== 'required' ||
          !next.options.allowCredentials?.length ||
          !challenge(next.options.challenge))
      )
        throw new Error();
      setProof(next);
    } else throw new Error();
    setCode('');
  }

  if (completed)
    return (
      <AuthTaskSection>
        <AuthNotice role="status">{signup ? m.auth_signup_created() : m.auth_kit_restored()}</AuthNotice>
        <a className="underline" href={login}>
          {m.auth_login_passkey()}
        </a>
      </AuthTaskSection>
    );
  if (ready)
    return (
      <AuthTaskSection>
        <AuthNotice role="status">{m.auth_kit_wait({ time: new Date(ready).toLocaleString() })}</AuthNotice>
        <a className="underline" href={login}>
          {m.auth_login_heading()}
        </a>
      </AuthTaskSection>
    );
  const mail = !step && (signup || proof?.stage === 'mail');
  return (
    <AuthTaskSection aria-busy={pending}>
      {!step && !signup && !proof && (
        <>
          <p>{m.auth_kit_lost()}</p>
          <Field>
            <FieldLabel htmlFor="kit-email">{m.auth_signup_email()}</FieldLabel>
            <Input
              id="kit-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              disabled={pending}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="kit-key">{m.auth_kit_key()}</FieldLabel>
            <Input
              id="kit-key"
              type="password"
              autoComplete="off"
              maxLength={43}
              value={key}
              disabled={pending}
              onChange={(e) => setKey(e.target.value)}
            />
          </Field>
        </>
      )}
      {mail && (
        <Field>
          <FieldLabel htmlFor="account-mail-code">{m.auth_kit_code()}</FieldLabel>
          <bdi dir="ltr" className="font-medium wrap-anywhere">
            {signup?.email ?? email}
          </bdi>
          <Input
            id="account-mail-code"
            autoFocus
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={22}
            value={code}
            disabled={pending}
            onChange={(e) => setCode(e.target.value.trim())}
          />
        </Field>
      )}
      {proof?.stage === 'hardware' && <p>{m.auth_kit_spare()}</p>}
      {step?.kind === 'kit' && (
        <RecoveryKit recoveryKey={step.key} onConfirmed={() => setStep({ ...step, kind: 'create' })} />
      )}
      {step?.kind === 'create' && <p>{m.auth_kit_create()}</p>}
      {step?.kind === 'exercise' && <p>{m.auth_kit_exercise()}</p>}
      {step?.kind === 'approve' && <p>{m.auth_kit_approve()}</p>}
      {step?.kind === 'finish' && !signup && <AuthNotice>{m.auth_kit_replace()}</AuthNotice>}
      {failed && <ErrorAlert>{step?.kind === 'finish' ? m.auth_kit_uncertain() : m.auth_kit_failed()}</ErrorAlert>}
      <AuthActions>
        {step?.kind !== 'kit' && (
          <Button
            aria-busy={pending}
            disabled={pending || (mail ? code.length !== 22 : !step && !proof && (!email || key.length !== 43))}
            onClick={() => run(advance)}
          >
            {step?.kind === 'finish'
              ? failed
                ? m.auth_recovery_retry_exact()
                : signup
                  ? m.auth_signup_heading()
                  : m.auth_kit_finish()
              : step?.kind === 'create'
                ? m.auth_security_passkey_add()
                : step?.kind === 'approve'
                  ? m.auth_kit_enroll()
                  : mail || proof || step?.kind === 'exercise'
                    ? m.auth_factor_verify()
                    : m.auth_login_continue()}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(async (signal) => {
              if (signup) {
                const result = await accountCommand(
                  '/signup/passkey/cancel',
                  { registration_id: signup.registration_id },
                  signal,
                );
                if (result.cancelled !== true) throw new Error();
              }
              if (!signal.aborted) cancel();
            })
          }
        >
          {m.auth_inventory_cancel()}
        </Button>
      </AuthActions>
      {failed && step?.kind === 'finish' && (
        <a className="underline" href={login}>
          {m.auth_login_passkey()}
        </a>
      )}
    </AuthTaskSection>
  );
}
