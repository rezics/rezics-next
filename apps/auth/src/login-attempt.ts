import { useRouter } from '@tanstack/react-router';
import { WebAuthnAbortService } from '@simplewebauthn/browser';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { guidedLink, socialReturn, type SocialAttempt, type SocialProvider } from './social';
import { retainLoginHistory, type LoginPhase, type LoginReturnRecord, type LoginReturnHistory } from './login-return';

type Method = LoginReturnRecord['method'] | 'continue';

// Browser ownership only: retiring a request cannot undo a server sign-in.
export class LoginAttempt {
  private active = true;
  restoringLocation = false;

  restoreLocation(query: string, provider?: SocialProvider) {
    // Replacing a consumed callback also notifies the router. Keep this attempt mounted.
    this.restoringLocation = true;
    try {
      window.history.replaceState(window.history.state, '', '/login' + query + (provider ? '#link-' + provider : ''));
    } catch {
      // Restricted history must not interrupt one-use completion.
    } finally {
      this.restoringLocation = false;
    }
  }

  private current: { method: Method; phase: LoginPhase } | null = null;
  private record: LoginReturnRecord | null = null;

  constructor(private readonly onUnknown?: (record: LoginReturnRecord) => void) {}

  snapshot() {
    return this.record;
  }

  private replaceable() {
    return !this.current || (this.current.method === 'autofill' && ['options', 'prompt'].includes(this.current.phase));
  }
  private pageGeneration = 0;

  // Choice changes and reads may replace conditional mediation, never a dispatched explicit operation.
  choose() {
    if (!this.active || !this.replaceable()) return false;
    this.cancel();
    this.pageGeneration += 1;
    return true;
  }

  begin(method: Method) {
    if (!this.active || !this.replaceable()) return null;
    this.cancel();
    this.pageGeneration += 1;
    const token = {
      method,
      phase: (method === 'password' || method === 'authenticator' || method === 'saved'
        ? 'dispatched'
        : 'options') as LoginPhase,
    };
    const observe = (phase: LoginPhase) => {
      if (!isCurrent() || method === 'continue') return;
      token.phase = phase;
      if ((method === 'saved' && phase === 'acknowledged') || (method === 'social' && phase === 'prompt')) {
        this.record = null;
        return;
      }
      this.record = { method, phase };
      if (phase === 'unknown') this.onUnknown?.(this.record);
    };
    this.current = token;
    const isCurrent = () => this.active && this.current === token;
    observe(token.phase);
    return {
      isCurrent,
      observe,
      finish: () => {
        if (!isCurrent()) return false;
        this.current = null;
        return true;
      },
    };
  }

  beginPageRead() {
    if (!this.choose()) return null;
    const generation = ++this.pageGeneration;
    let finished = false;
    const isCurrent = () => this.active && !finished && this.pageGeneration === generation;
    return {
      isCurrent,
      finish: () => {
        if (!isCurrent()) return false;
        finished = true;
        return true;
      },
      retire: () => {
        finished = true;
        if (this.pageGeneration === generation) this.pageGeneration += 1;
      },
    };
  }

  private cancel() {
    const previous = this.current;
    this.current = null;
    if (previous && (previous.method === 'passkey' || previous.method === 'autofill'))
      WebAuthnAbortService.cancelCeremony();
  }

  retire() {
    this.active = false;
    this.pageGeneration += 1;
    this.cancel();
  }
}

export function useLoginJourney(initialHistory: LoginReturnHistory = []) {
  const { history } = useRouter();
  const sequence = useRef(0);
  const [journey, setJourney] = useState<{
    key: number;
    query: string;
    social: SocialAttempt | null;
    cancelled: boolean;
    link: SocialProvider | null;
    attempt: LoginAttempt;
    restored: boolean;
  } | null>(null);
  const [records, setRecords] = useState<LoginReturnHistory>(initialHistory);
  useLayoutEffect(() => {
    let current: LoginAttempt | null = null;
    // The active choice already explains uncertainty. Publish it as history
    // only when leaving this journey, even if another method ran in between.
    let unresolved: LoginReturnRecord | null = null;
    const remember = () => {
      const earlier = unresolved;
      unresolved = null;
      const record = current?.snapshot();
      if (earlier) setRecords((previous) => retainLoginHistory(previous, earlier));
      if (record && record !== earlier) setRecords((previous) => retainLoginHistory(previous, record));
    };
    const replace = (restored = false) => {
      remember();
      current?.retire();
      current = new LoginAttempt((record) => {
        unresolved ??= record;
      });
      const search = history.location.search;
      const callback = search === '?social=signin' || search === '?social=error';
      const social = restored ? null : socialReturn('signin', search);
      setJourney({
        key: ++sequence.current,
        query: callback ? (social?.query ?? '') : search,
        attempt: current,
        restored,
        social,
        link: guidedLink(search, history.location.hash)?.provider ?? null,
        cancelled: callback && (!social || search === '?social=error'),
      });
    };
    const leave = () => {
      remember();
      current?.retire();
      current = null;
      setJourney(null);
    };
    const unsubscribe = history.subscribe(({ location }) => {
      if (current?.restoringLocation) return;
      if (location.pathname === '/login') replace();
      else leave();
    });
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && history.location.pathname === '/login') replace(true);
    };
    // React must remove credential and private choice DOM before this event returns to the browser.
    const hide = () => flushSync(leave);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    replace();
    return () => {
      current?.retire();
      unsubscribe();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [history]);
  return { journey, records, dismiss: () => setRecords([]) };
}
