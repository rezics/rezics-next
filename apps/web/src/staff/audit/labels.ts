import { BadgeCheck, BookOpenCheck, Globe, KeyRound, ShieldCheck, UserRoundCog, type LucideIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

type Category = 'exposure' | 'account' | 'grant' | 'verification' | 'moderation' | 'catalogue';
export const icons: Record<Category, LucideIcon> = {
  exposure: Globe,
  account: UserRoundCog,
  grant: KeyRound,
  verification: BadgeCheck,
  moderation: ShieldCheck,
  catalogue: BookOpenCheck,
};

export const actions: Record<string, [Category, () => string]> = {
  'access.exposure.open': ['exposure', m.staff_audit_open],
  'access.exposure.close': ['exposure', m.staff_audit_close],
  'access.account.suspend': ['account', m.staff_audit_suspend],
  'access.account.reinstate': ['account', m.staff_audit_reinstate],
  'access.account.set_rate_tier': ['account', m.staff_audit_tier],
  'access.grant.create': ['grant', m.staff_audit_grant],
  'access.grant.change': ['grant', m.staff_audit_edit],
  'access.grant.revoke': ['grant', m.staff_audit_revoke],
  'access.role-grant.create': ['grant', m.staff_audit_role],
  'access.role-grant.change': ['grant', m.staff_audit_role_change],
  'access.role-grant.revoke': ['grant', m.staff_audit_role_revoke],
  'access.agent-verification.approve': ['verification', m.staff_audit_approve],
  'access.agent-verification.reject': ['verification', m.staff_audit_reject],
  'access.agent-verification.revoked': ['verification', m.staff_audit_unverify],
  'access.agent-claim.revoke': ['verification', m.agentclaim_release],
  'content.moderation:takedown': ['moderation', m.staff_audit_takedown],
  'content.moderation.revision-restriction': ['moderation', m.staff_audit_revision],
  'content.manuscript.takedown': ['moderation', m.staff_audit_manuscript],
  'content.manuscript.restrict-revision': ['moderation', m.staff_audit_manuscript_revision],
  'content.media.takedown': ['moderation', m.staff_audit_media],
  'content.report.triage': ['moderation', m.staff_audit_triage],
  'definitions.publish': ['catalogue', m.staff_audit_publish],
  'definitions.activate': ['catalogue', m.staff_audit_activate],
  'definition_catalogues.publish_artifact': ['catalogue', m.staff_audit_artifact],
  'definition_catalogues.activate': ['catalogue', m.staff_audit_catalogue],
  'subject.accept_candidate': ['catalogue', m.staff_audit_accept],
  'subject.reject_candidate': ['catalogue', m.staff_audit_decline],
  'content.report.dismiss': ['moderation', m.staff_audit_dismiss],
  'content.resolve-appeal': ['moderation', m.staff_audit_appeal],
};
export const results = {
  recorded: m.staff_audit_recorded,
  unchanged: m.staff_audit_unchanged,
  accepted: m.staff_audit_accepted,
};
