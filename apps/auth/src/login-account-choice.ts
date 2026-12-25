import { canContinueAsCurrentAccount, type SignInPage, type SignInPageResult } from './signin-page';

type Uncertain = false | 'sign-in' | 'saved';
type Review = { uncertain: Uncertain; previousViewer?: string | null; selectedViewer?: string };
export type LoginAccountChoice =
  | { kind: 'loading' | 'unavailable' | 'uncertain'; review: Review }
  | {
      kind: 'ready';
      page: SignInPage;
      mode: 'current' | 'credentials';
      observation: 'initial' | 'selected' | 'reviewed' | 'changed' | 'signed-out';
      uncertain: Uncertain;
    };

export const initialLoginChoice = (): LoginAccountChoice => ({
  kind: 'loading',
  review: { uncertain: false },
});

export function loginReview(choice: LoginAccountChoice): Review {
  return choice.kind === 'ready'
    ? {
        uncertain: choice.uncertain,
        previousViewer: choice.page.viewer.kind === 'signed-in' ? choice.page.viewer.account_id : null,
      }
    : choice.review;
}

export function observedLoginChoice(
  result: SignInPageResult,
  review: Review,
  explicit: boolean,
  returned = false,
): LoginAccountChoice {
  if (result.kind === 'unavailable') return { kind: 'unavailable', review };
  const { page } = result;
  const viewer = page.viewer.kind === 'signed-in' ? page.viewer.account_id : null;
  return {
    kind: 'ready',
    page,
    mode: viewer ? 'current' : 'credentials',
    observation: !explicit
      ? 'initial'
      : !viewer
        ? 'signed-out'
        : review.selectedViewer
          ? viewer === review.selectedViewer
            ? 'selected'
            : 'changed'
          : returned || review.previousViewer === undefined || viewer === review.previousViewer
            ? 'reviewed'
            : 'changed',
    uncertain: review.uncertain,
  };
}

export function loginShowsCredentials(choice: LoginAccountChoice): boolean {
  return choice.kind === 'ready' && (choice.mode === 'credentials' || choice.page.continuation.requires_sign_in);
}

export function loginCanContinue(choice: LoginAccountChoice): boolean {
  return choice.kind === 'ready' && choice.mode === 'current' && canContinueAsCurrentAccount(choice.page);
}
