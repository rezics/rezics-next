import {
  profileChanges,
  profilePatchAdmitted,
  type ProfileValues,
  type ProfilePatch,
  ProfileEditor,
  profileFieldErrors,
  type ProfileEditorIO,
  type ProfileScope,
} from '../../settings/ports/profile-editor';

export function scopedChanges(known: ProfileValues, draft: ProfileValues, scope: ProfileScope): ProfilePatch {
  const { publicViews, speakersListed, ...profile } = profileChanges(known, draft);
  return scope === 'profile'
    ? profile
    : {
        ...(publicViews ? { publicViews } : {}),
        ...(speakersListed !== undefined ? { speakersListed } : {}),
      };
}

/** An approval belongs to this instance's exact viewer/target and visible, locked draft. */
export class AccountProfileEditor extends ProfileEditor {
  private confirmation: ProfileScope | null = null;
  private approvals = new Set<() => void>();
  confirmationSnapshot = () => this.confirmation;
  subscribeConfirmation = (listener: () => void) => {
    this.approvals.add(listener);
    return () => {
      this.approvals.delete(listener);
    };
  };
  constructor(io: ProfileEditorIO, initial: ProfileValues | null = null) {
    super(io, initial);
  }
  private announce(scope: ProfileScope | null) {
    this.confirmation = scope;
    this.approvals.forEach((listener) => listener());
  }
  override edit(patch: Partial<ProfileValues>) {
    if (!this.confirmation) super.edit(patch);
  }
  override async submit(scope: ProfileScope) {
    if (!this.canWrite()) return;
    const { known, draft, attempt, phase, readAuthority, commandRetryAt, editing } = this.snapshot();
    if (!known || !draft || attempt || this.confirmation || ['saving', 'reloading', 'unavailable'].includes(phase))
      return;
    const patch = scopedChanges(known, draft, scope);
    if (
      readAuthority !== 'allowed' ||
      commandRetryAt > this.ambient.now() ||
      (scope === 'profile' && Object.keys(profileFieldErrors(draft)).length) ||
      !Object.keys(patch).length ||
      !profilePatchAdmitted(patch, editing)
    )
      return;
    this.announce(scope);
  }
  cancelConfirmation = () => {
    this.announce(null);
  };
  async confirm() {
    const scope = this.confirmation;
    if (!scope) return;
    // Create the immutable command while the reviewed draft is still locked. Clearing
    // confirmation first would let a subscriber replace it before submit captures it.
    const pending = super.submit(scope);
    this.announce(null);
    await pending;
  }
  override retire() {
    super.retire();
    this.cancelConfirmation();
    this.approvals.clear();
  }
  override unavailable(error?: unknown) {
    this.cancelConfirmation();
    super.unavailable(error);
  }
  override receive(current: ProfileValues) {
    this.cancelConfirmation();
    super.receive(current);
  }
  override async reload() {
    this.cancelConfirmation();
    await super.reload();
  }
}
