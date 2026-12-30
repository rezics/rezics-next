import { exposureGroupLabel } from '../../platform/exposure/groups';
import { m } from '../../paraglide/messages.js';

export type PermissionPresentation = {
  label: string;
  effect: string;
  showEffect: boolean;
  identifier: string;
};

type Copy = () => string;

const actionCopy: Record<string, Copy> = {
  'collection:read': m.access_permission_read,
  'realm:read': m.access_permission_read,
  'collection:update': m.access_permission_edit,
  'realm:manage': m.access_permission_manage,
  'collection:delete': m.access_permission_delete,
  'realm:ban': m.access_permission_ban,
  'realm:publish': m.access_permission_publish,
  'access:grant': m.access_permission_access,
  'moderation:takedown': m.access_permission_moderate,
  'realm:join': m.access_permission_join,
  'realm:participate': m.access_permission_participate,
  'context:accept': m.access_permission_context_accept,
  'context:adopt': m.access_permission_context_adopt,
  'post:revise': m.access_permission_post_revise,
  'post:delete': m.access_permission_post_erase,
  'edition:sell': m.access_permission_edition_sell,
  'edition:unpublish': m.access_permission_edition_unpublish,
  'media:create': m.access_permission_media_create,
  'media:read': m.access_permission_media_read,
  'media:read_reservation': m.access_permission_media_read_reservation,
  'media:complete': m.access_permission_media_complete,
  'media:delete': m.access_permission_media_erase,
  'media:import_from_url': m.access_permission_media_import,
  'music:view': m.access_permission_music_view,
  'music:upload': m.access_permission_music_upload,
  'music:review': m.access_permission_music_review,
  'video:view': m.access_permission_video_view,
  'video:upload': m.access_permission_video_upload,
  'video:master': m.access_permission_video_master,
  'video:review': m.access_permission_video_review,
  'video:publish': m.access_permission_video_publish,
  'video:moderate': m.access_permission_video_moderate,
  'account:assign_reserved_handle': m.access_permission_account_assign_reserved_handle,
  'account:read_erasure': m.access_permission_account_read_erasure,
  'account:reinstate': m.access_permission_account_reinstate,
  'account:renew_cleanup': m.access_permission_account_renew_cleanup,
  'account:set_rate_tier': m.access_permission_account_set_rate_tier,
  'account:suspend': m.access_permission_account_suspend,
  'account:verify_agent': m.access_permission_account_verify_agent,
  'board:read': m.access_permission_read,
  'client:manage': m.access_permission_client_manage,
  'context:create': m.access_permission_context_create,
  'definitions:activate': m.access_permission_definitions_activate,
  'definitions:publish': m.access_permission_definitions_publish,
  'exposure:close': m.access_permission_exposure_close,
  'exposure:manage_read': m.access_permission_exposure_manage_read,
  'exposure:open': m.access_permission_exposure_open,
  'gate:any': m.access_permission_gate_any,
  'moderation:hide': m.access_permission_moderation_hide,
  'moderation:inspect_restricted': m.access_permission_inspect_restricted,
  'moderation:read_reports': m.access_permission_moderation_read_reports,
  'offer:create': m.access_permission_offer_create,
  'offer:manage': m.access_permission_offer_manage,
  'offer:read': m.access_permission_offer_read,
  'order:create': m.access_permission_order_create,
  'organization:create': m.access_permission_organization_create,
  'payout_statement:list': m.access_permission_payout_statement_list,
  'payout_statement:mark_paid': m.access_permission_payout_statement_mark_paid,
  'payout_statement:read': m.access_permission_payout_statement_read,
  'presentation:activate': m.access_permission_presentation_activate,
  'presentation:publish': m.access_permission_presentation_publish,
  'realm:approve_claim': m.access_permission_realm_approve_claim,
  'realm:create': m.access_permission_realm_create,
  'realm:restore': m.access_permission_realm_restore,
  'source_fence:read': m.access_permission_source_fence_read,
  'source_fence:takedown': m.access_permission_source_fence_takedown,
  'source_statistic:write': m.access_permission_source_statistic_write,
  'trash:recover': m.trash_permission,
  'moderation:inspect_restricted': m.access_permission_inspect_restricted,
  'staff:read_audit': m.staff_audit_permission,
  'statement:propose': m.access_permission_statement_propose,
  'subject:batch_write': m.access_permission_subject_batch_write,
  'subject:create': m.access_permission_subject_create,
  'subject:merge': m.access_permission_subject_merge,
  'zone:create': m.access_permission_zone_create,
  'statement:delete': m.access_permission_delete,
  'statement:restore': m.access_permission_restore,
  'classification_ballot:set': m.access_permission_ballot_set,
  'classification_ballot:read_own': m.access_permission_ballot_read,
  'thread:classify': m.access_permission_thread_classify,
  'thread:create': m.access_permission_thread_create,
  'thread:read': m.access_permission_read,
  'post:create': m.access_permission_post_create,
  'post:read': m.access_permission_read,
  'report:create': m.access_permission_report_create,
  'reaction:set': m.access_permission_reaction_set,
  'edition:read': m.access_permission_read,
  'context:delete': m.access_permission_delete,
  'context:restore': m.access_permission_restore,
  'zone:read': m.access_permission_read,
  'zone:configure': m.access_permission_manage,
  'zone:publish': m.access_permission_publish,
  'zone:delete': m.access_permission_delete,
  'zone:restore': m.access_permission_restore,
};

const roleCopy: Record<string, Copy> = {
  'community.realm.owner': m.access_role_owner,
  'community.realm.standing': m.access_role_standing,
  'community.realm.member': m.access_role_member,
  'community.realm.moderator': m.access_role_moderator,
  'content.board.owner': m.access_role_owner,
  'content.board.standing': m.access_role_standing,
  'content.thread.owner': m.access_role_owner,
  'content.thread.standing': m.access_role_standing,
  'content.post.owner': m.access_role_owner,
  'content.post.standing': m.access_role_standing,
  'content.edition.owner': m.access_role_owner,
  'content.media.owner': m.access_role_owner,
  'commerce.offer.owner': m.access_role_owner,
  'commerce.offer.standing': m.access_role_standing,
  'commerce.payout.owner': m.access_role_owner,
  'semantic.context.owner': m.access_role_owner,
  'semantic.context.moderator': m.access_role_moderator,
  'semantic.revision.author': m.access_role_revision_author,
  'semantic.subject.classification_ballot_standing': m.access_role_ballot_standing,
  'library.collection.owner': m.access_role_owner,
  'semantic.zone.owner': m.access_role_owner,
  'platform.governance': m.access_role_governance,
};

export function permissionPresentation(identifier: string): PermissionPresentation {
  const feature = identifier.startsWith('gate:') && exposureGroupLabel(identifier.slice(5));
  const label = feature ? m.staff_permissions_gate({ feature }) : actionCopy[identifier]?.();
  const explanation = identifier === 'thread:classify' ? m.access_permission_thread_classify_effect() : undefined;
  return {
    label: label ?? m.access_permission_unknown(),
    effect:
      explanation ?? (label ? m.access_permission_effect({ permission: label }) : m.access_permission_unknown_effect()),
    showEffect: !label || !!explanation,
    identifier,
  };
}

export function rolePresentation(identifier: string): { label: string; identifier: string } {
  return {
    label: roleCopy[identifier]?.() ?? m.access_role_installed(),
    identifier,
  };
}
