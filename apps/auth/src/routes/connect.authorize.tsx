import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import {
  developerRedirectUri,
  developerPublication,
  isDeveloperClientId,
  type DeveloperPublication,
} from '@rezics/auth-contract';
import { appDirectoryMessages } from '../app-directory-messages';
import { AuthActions, AuthNotice, AuthTask, AuthTaskSection } from '../auth-task-view';
import { AuthButton, authLinkClass } from '../button';
import { AuthPage } from '../frame';
import { privateAuthRead } from '../private-auth-read';
import { readJsonBounded } from '../private-auth-json';
import { m } from '../paraglide/messages.js';
import { useInterfaceLocale } from '../locale-observation';

const explanation = {
  en: [
    'This app receives a unique identifier for sign-in. Your email, profile and Library stay private.',
    'Test client · Owner only',
  ],
  'zh-Hant': ['此應用程式只會收到專用登入識別碼。你的電子郵件、個人檔案和書庫仍為私人資料。', '測試中 · 僅限擁有者'],
  'zh-Hans': ['此应用只会收到专用登录标识符。你的邮箱、个人资料和书库仍为私人数据。', '测试中 · 仅限所有者'],
  de: [
    'Diese App erhält eine eigene Anmeldekennung. E-Mail, Profil und Bibliothek bleiben privat.',
    'Testzugang · Nur für Eigentümer',
  ],
  es: [
    'Esta aplicación recibe un identificador exclusivo para iniciar sesión. Tu correo, perfil y biblioteca siguen siendo privados.',
    'En pruebas · Solo el propietario',
  ],
  fr: [
    'Cette application reçoit un identifiant de connexion unique. Votre adresse e-mail, votre profil et votre bibliothèque restent privés.',
    'Test · Propriétaire uniquement',
  ],
  ja: [
    'このアプリに渡すのはログイン専用の識別子です。メールアドレス、プロフィール、ライブラリは共有されません。',
    'テスト中 · 所有者のみ',
  ],
  ko: [
    '이 앱에는 로그인 전용 식별자만 전달됩니다. 이메일, 프로필, 라이브러리는 공개되지 않습니다.',
    '테스트 중 · 소유자 전용',
  ],
};
type Review = {
  client_id: string;
  account_id: string;
  name: string;
  email: string | null;
  redirect_uri: string;
  testing: boolean;
  publication: DeveloperPublication | null;
  connected: boolean;
  until: number;
  review: string;
};
function parse(value: unknown, query: string): Review {
  const params = new URLSearchParams(query);
  const item = value as Partial<Review> | null;
  if (
    !item ||
    !item.client_id ||
    !isDeveloperClientId(item.client_id) ||
    item.client_id !== params.get('client_id') ||
    typeof item.account_id !== 'string' ||
    !item.account_id ||
    typeof item.name !== 'string' ||
    !item.name ||
    !(item.email === null || typeof item.email === 'string') ||
    typeof item.redirect_uri !== 'string' ||
    item.redirect_uri !== params.get('redirect_uri') ||
    typeof item.testing !== 'boolean' ||
    typeof item.connected !== 'boolean' ||
    typeof item.until !== 'number' ||
    typeof item.review !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(item.review)
  )
    throw new Error();
  if (developerRedirectUri(item.redirect_uri) !== item.redirect_uri) throw new Error();
  const publication = item.testing ? null : developerPublication(item.publication, item.redirect_uri);
  if (item.testing ? item.publication !== null : !publication) throw new Error();
  return { ...item, publication } as Review;
}

async function send(path: string, body: object, signal: AbortSignal) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  return { status: response.status, value: response.ok ? await readJsonBounded(response, 8192, signal) : null };
}

export const Route = createFileRoute('/connect/authorize')({
  head: () => ({ meta: [{ title: `${m.auth_consent_heading()} · REZICS` }] }),
  component: ConnectPage,
});

function ConnectPage() {
  const { history } = useRouter();
  const read = () => history.location.search;
  const query = useSyncExternalStore(history.subscribe, read, read);
  return (
    <AuthPage heading={m.auth_consent_heading()}>
      <ConnectRequest key={query} query={query} />
    </AuthPage>
  );
}

function ConnectRequest({ query }: { query: string }) {
  const locale = useInterfaceLocale();
  const [state, setState] = useState<Review | 'loading' | 'login' | 'invalid' | 'unavailable' | 'stale' | 'unknown'>(
    'loading',
  );
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const operation = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const approvalSent = useRef(false);
  const login = `/login?${new URLSearchParams({ return_to: '/connect/authorize' + query })}`;
  useLayoutEffect(() => {
    const enter = () => {
      submitting.current = false;
      setBusy(false);
      // Leaving after sending approval cannot undo it. Never present a second
      // decision on a cached return while the earlier outcome is unknown.
      if (approvalSent.current) {
        setState('unknown');
        return;
      }
      const controller = new AbortController();
      operation.current = controller;
      setState('loading');
      void privateAuthRead(async (signal) => {
        const { status, value } = await send('/connect/review', { query }, signal);
        if (signal.aborted || controller !== operation.current) return;
        setState(
          status === 200
            ? parse(value, query)
            : status === 401
              ? 'login'
              : status === 409
                ? 'stale'
                : status === 429 || status >= 500
                  ? 'unavailable'
                  : 'invalid',
        );
      }, controller.signal).catch(() => {
        if (controller === operation.current) setState('unavailable');
      });
    };
    const leave = () => {
      operation.current?.abort();
      operation.current = null;
      setState('loading');
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) enter();
    };
    enter();
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', back);
    return () => {
      leave();
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', back);
    };
  }, [query, attempt]);

  const decide = async (app: Review, allow: boolean) => {
    if (!operation.current || submitting.current) return;
    submitting.current = true;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    try {
      const { status, value } = await privateAuthRead((signal) => {
        approvalSent.current = allow;
        return send('/connect/decision', { query, allow, until: app.until, review: app.review }, signal);
      }, controller.signal);
      if (controller !== operation.current) return;
      if (status === 409) {
        approvalSent.current = false;
        setState('stale');
        return;
      }
      if (
        status !== 200 ||
        !value ||
        typeof value !== 'object' ||
        !('redirect' in value) ||
        typeof value.redirect !== 'string'
      )
        throw new Error();
      const target = new URL(value.redirect);
      if (
        target.hash ||
        target.searchParams.size !== 3 ||
        target.searchParams.get('state') !== new URLSearchParams(query).get('state') ||
        target.searchParams.get('iss') !== `${window.location.origin}/connect` ||
        (allow ? !target.searchParams.get('code') : target.searchParams.get('error') !== 'access_denied')
      )
        throw new Error();
      target.search = '';
      if (target.href !== app.redirect_uri) throw new Error();
      window.location.replace(value.redirect);
      approvalSent.current = false;
    } catch {
      if (controller === operation.current) setState(allow ? 'unknown' : 'unavailable');
    }
  };

  if (typeof state === 'string')
    return (
      <AuthTask>
        <p role="status">
          {state === 'loading'
            ? m.auth_consent_loading()
            : state === 'login'
              ? m.auth_consent_sign_in_required()
              : state === 'invalid'
                ? m.auth_consent_not_found()
                : state === 'stale'
                  ? m.auth_consent_stale_review()
                  : state === 'unknown'
                    ? m.auth_consent_history_unknown()
                    : m.auth_failure_unavailable()}
        </p>
        {state === 'login' ? (
          <a href={login} className={authLinkClass('default')}>
            {m.auth_login_heading()}
          </a>
        ) : state === 'unknown' ? (
          <a href="/security#connections">{m.auth_consent_review_current()}</a>
        ) : state === 'invalid' ? (
          <a href={login + '&prompt=select_account'} className={authLinkClass('link')}>
            {m.auth_login_switch_account()}
          </a>
        ) : state !== 'loading' ? (
          <AuthButton onClick={() => retry(attempt + 1)}>{m.auth_login_retry()}</AuthButton>
        ) : null}
      </AuthTask>
    );
  const [privacy, test] = explanation[locale];
  const labels = appDirectoryMessages(locale);
  const publication = state.publication;
  return (
    <AuthTask>
      <AuthTaskSection>
        <span className="text-sm text-muted-foreground">{m.auth_consent_request()}</span>
        <h2>
          <bdi className="wrap-anywhere">{state.name}</bdi>
        </h2>
        {publication ? (
          <div className="grid min-w-0 gap-1">
            <bdi dir="ltr" className="wrap-anywhere text-sm font-semibold">
              {new URL(publication.homepage).hostname}
            </bdi>
            <div className="flex flex-wrap gap-x-4">
              {(['homepage', 'privacy', 'support'] as const).map((key) => (
                <a
                  key={key}
                  className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                  href={publication[key]}
                  referrerPolicy="no-referrer"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {labels[key]}
                </a>
              ))}
            </div>
          </div>
        ) : null}
        <p dir="ltr" className="wrap-anywhere font-mono text-sm">
          {state.redirect_uri}
        </p>
        {state.testing ? <p className="text-sm font-medium">{test}</p> : null}
      </AuthTaskSection>
      <AuthNotice>
        <strong>{m.auth_login_current_account({ account: state.email ?? state.account_id })}</strong>
        <p>{privacy}</p>
        <p>{state.connected ? m.auth_consent_already_granted() : m.auth_consent_new()}</p>
      </AuthNotice>
      <AuthActions>
        <AuthButton disabled={busy} onClick={() => void decide(state, true)}>
          {m.auth_consent_approve()}
        </AuthButton>
        <AuthButton disabled={busy} variant="outline" onClick={() => void decide(state, false)}>
          {m.auth_consent_decline()}
        </AuthButton>
      </AuthActions>
      {!busy ? (
        <a href={login + '&prompt=select_account'} className={authLinkClass('link')}>
          {m.auth_login_switch_account()}
        </a>
      ) : null}
    </AuthTask>
  );
}
