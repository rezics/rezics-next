import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { InlineAuthenticationProof, InlineFactorResult } from './inline-reauthentication';
import type { SignInChallenge } from './sign-in-transport';

type State = { challenge: SignInChallenge | null; message: string };
const empty: State = { challenge: null, message: '' };

export function useInlineAuthenticator(enabled: boolean) {
  const current = useRef(empty);
  const [state, setState] = useState(empty);
  const update = useCallback((next: State) => {
    current.current = next;
    setState(next);
  }, []);
  const clear = useCallback(() => update(empty), [update]);
  useLayoutEffect(() => {
    if (!enabled) clear();
  }, [enabled, clear]);

  function observe(result: InlineFactorResult) {
    if (result.kind === 'factor') update({ challenge: result.challenge, message: '' });
    else update({ challenge: result.restart ? null : current.current.challenge, message: result.message });
  }

  function admits(proof: InlineAuthenticationProof) {
    return enabled && current.current.challenge === ('challenge' in proof ? proof.challenge : null);
  }

  return { ...state, clear, observe, admits };
}
