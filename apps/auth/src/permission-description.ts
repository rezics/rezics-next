import type { PersonalAgentScope } from '@rezics/auth-contract';
import { m } from './paraglide/messages.js';

type Message = () => string;

const agentPermissions = {
  'agent_blog:read': [m.auth_agent_blog_read, m.auth_agent_blog_read_detail],
  'agent_blog:draft': [m.auth_agent_blog_draft, m.auth_agent_blog_draft_detail],
  'agent_blog:manage': [m.auth_agent_blog_manage, m.auth_agent_blog_manage_detail],
  'agent_blog:publish': [m.auth_agent_blog_publish, m.auth_agent_blog_publish_detail],
  'agent_chats:read': m.auth_agent_chats_read,
  'agent_chats:write': m.auth_agent_chats_write,
  'agent_collections:read': m.auth_agent_collections_read,
  'agent_collections:write': m.auth_agent_collections_write,
  'agent_community:read': [m.auth_agent_community_read, m.auth_agent_community_read_detail],
  'agent_community:write': m.auth_agent_community_write,
  'agent_feeds:read': [m.auth_agent_feeds_read, m.auth_agent_feeds_read_detail],
  'agent_feeds:write': m.auth_agent_feeds_write,
  'agent_labels:write': [m.auth_agent_labels_write, m.auth_agent_labels_write_detail],
  'agent_library:read': [m.auth_agent_library_read, m.auth_agent_library_read_detail],
  'agent_library:write': m.auth_agent_library_write,
  'agent_memos:create': m.auth_agent_memos_create,
  'agent_memos:read': m.auth_agent_memos_read,
  'agent_memos:revise': m.auth_agent_memos_revise,
  'agent_notes:create': m.auth_agent_notes_create,
  'agent_notes:read': m.auth_agent_notes_read,
  'agent_notes:revise': m.auth_agent_notes_revise,
  'agent_progress:read': [m.auth_agent_progress_read, m.auth_agent_progress_read_detail],
  'agent_progress:write': m.auth_agent_progress_write,
  'agent_ratings:read': [m.auth_agent_ratings_read, m.auth_agent_ratings_read_detail],
  'agent_ratings:write': [m.auth_agent_ratings_write, m.auth_agent_ratings_write_detail],
  'agent_studio:read': [m.auth_agent_studio_read, m.auth_agent_studio_read_detail],
  'agent_studio:write': m.auth_agent_studio_write,
  'agent_subjects:read': [m.auth_agent_subjects_read, m.auth_agent_subjects_read_detail],
  'agent_tables:create': m.auth_agent_tables_create,
  'agent_tables:read': m.auth_agent_tables_read,
  'agent_tables:revise': m.auth_agent_tables_revise,
} satisfies Record<PersonalAgentScope, Message | [label: Message, detail: Message]>;

// Keep grant administration distinct from the corresponding hosted media operation.
const hostedMediaPermissions = [
  [
    'drive:read',
    'gate:drive_read',
    m.auth_permission_description_drive_read,
    m.auth_permission_description_drive_read_detail,
  ],
  [
    'drive:write',
    'gate:drive_write',
    m.auth_permission_description_drive_write,
    m.auth_permission_description_drive_write_detail,
  ],
  [
    'drive:upload',
    'gate:drive_upload',
    m.auth_permission_description_drive_upload,
    m.auth_permission_description_drive_upload_detail,
  ],
  [
    'drive:share',
    'gate:drive_share',
    m.auth_permission_description_drive_share,
    m.auth_permission_description_drive_share_detail,
  ],
  [
    'drive:publish',
    'gate:drive_publish',
    m.auth_permission_description_drive_publish,
    m.auth_permission_description_drive_publish_detail,
  ],
  [
    'drive:transfer',
    'gate:drive_transfer',
    m.auth_permission_description_drive_transfer,
    m.auth_permission_description_drive_transfer_detail,
  ],
  [
    'drive:review',
    'gate:drive_review',
    m.auth_permission_description_drive_review,
    m.auth_permission_description_drive_review_detail,
  ],
  [
    'drive:admin',
    'gate:drive_admin',
    m.auth_permission_description_drive_admin,
    m.auth_permission_description_drive_admin_detail,
  ],
  [
    'drive:download',
    'gate:drive_download',
    m.auth_permission_description_drive_download,
    m.auth_permission_description_drive_download_detail,
  ],
  [
    'drive:anonymous',
    'gate:drive_anonymous',
    m.auth_permission_description_drive_anonymous,
    m.auth_permission_description_drive_anonymous_detail,
  ],

  [
    'music:review',
    'gate:music_review',
    m.auth_permission_description_music_review,
    m.auth_permission_description_music_review_detail,
  ],
  [
    'music:upload',
    'gate:music_upload',
    m.auth_permission_description_music_upload,
    m.auth_permission_description_music_upload_detail,
  ],
  [
    'music:view',
    'gate:music_view',
    m.auth_permission_description_music_view,
    m.auth_permission_description_music_view_detail,
  ],
  [
    'video:view',
    'gate:video_view',
    m.auth_permission_description_video_view,
    m.auth_permission_description_video_view_detail,
  ],
  [
    'video:upload',
    'gate:video_upload',
    m.auth_permission_description_video_upload,
    m.auth_permission_description_video_upload_detail,
  ],
  [
    'video:master',
    'gate:video_master',
    m.auth_permission_description_video_master,
    m.auth_permission_description_video_master_detail,
  ],
  [
    'video:review',
    'gate:video_review',
    m.auth_permission_description_video_review,
    m.auth_permission_description_video_review_detail,
  ],
  [
    'video:publish',
    'gate:video_publish',
    m.auth_permission_description_video_publish,
    m.auth_permission_description_video_publish_detail,
  ],
  [
    'video:moderate',
    'gate:video_moderate',
    m.auth_permission_description_video_moderate,
    m.auth_permission_description_video_moderate_detail,
  ],
] as const;

/** Presentation only: exact native scopes, never registration or grant authority.
 * Protocol scopes: services/auth/src/website-provider.ts and website.ts.
 * Actions: semantic/http/subjects.ts and access/README.md in services/kernel/src.
 * Membership: organization-membership.ts. Gate exceptions: services/kernel/src/access/gates/README.md.
 * Unknown tokens (including familiar prefixes) deliberately keep the fallback.
 */
export function permissionDescription(scope: string): {
  label: string;
  detail: string;
  alwaysShowDetail?: true;
  unknown?: true;
} {
  if (Object.hasOwn(agentPermissions, scope)) {
    const message = agentPermissions[scope as PersonalAgentScope];
    if (typeof message === 'function') return { label: message(), detail: m.auth_device_scope_limit() };
    const [label, detail] = message;
    return { label: label(), detail: detail(), alwaysShowDetail: true };
  }
  for (const [action, gate, label, detail] of hostedMediaPermissions) {
    if (scope === action) return { label: label(), detail: detail() };
    if (scope === gate)
      return {
        label: m.auth_permission_description_video_gate({ permission: label() }),
        detail: m.auth_permission_description_video_gate_detail(),
      };
  }
  switch (scope) {
    case 'openid':
      return { label: m.auth_consent_scope_openid(), detail: m.auth_permission_description_openid_detail() };
    case 'offline_access':
      return {
        label: m.auth_consent_scope_offline_access(),
        detail: m.auth_permission_description_offline_access_detail(),
      };
    case 'library_entry:list':
      return { label: m.auth_device_library_entry_list(), detail: m.auth_device_scope_limit() };
    case 'library_resource:read':
      return { label: m.auth_device_library_resource_read(), detail: m.auth_device_scope_limit() };
    case 'library_resource:write':
      return { label: m.auth_device_library_resource_write(), detail: m.auth_device_scope_limit() };
    case 'progress_session:list':
      return { label: m.auth_device_progress_session_list(), detail: m.auth_device_scope_limit() };
    case 'app_data:read':
      return { label: m.auth_device_app_data_read(), detail: m.auth_device_scope_limit() };
    case 'app_data:write':
      return { label: m.auth_device_app_data_write(), detail: m.auth_device_scope_limit() };
    case 'private_file:read':
      return { label: m.auth_device_private_file_read(), detail: m.auth_device_scope_limit() };
    case 'private_file:write':
      return { label: m.auth_device_private_file_write(), detail: m.auth_device_scope_limit() };
    case 'copy:list':
      return { label: m.auth_device_copy_list(), detail: m.auth_device_scope_limit() };
    case 'collection:read':
      return { label: m.auth_device_collection_read(), detail: m.auth_device_scope_limit() };
    case 'footprint:read':
      return { label: m.auth_device_footprint_read(), detail: m.auth_device_scope_limit() };
    case 'footprint:write':
      return { label: m.auth_device_footprint_write(), detail: m.auth_device_scope_limit() };
    case 'library_entry:read':
      return { label: m.auth_device_library_entry_read(), detail: m.auth_device_scope_limit() };
    case 'library_entry:update':
      return { label: m.auth_device_library_entry_update(), detail: m.auth_device_scope_limit() };
    case 'progress_session:read':
      return { label: m.auth_device_progress_session_read(), detail: m.auth_device_scope_limit() };
    case 'progress_session:create':
      return { label: m.auth_device_progress_session_create(), detail: m.auth_device_scope_limit() };
    case 'progress_session:update':
      return { label: m.auth_device_progress_session_update(), detail: m.auth_device_scope_limit() };
    case 'rating:vote':
      return {
        label: m.auth_device_rating_vote(),
        detail: m.auth_device_rating_vote_detail(),
        alwaysShowDetail: true,
      };
    case 'launcher:observe':
      return {
        label: m.auth_device_launcher_observe(),
        detail: m.auth_device_launcher_observe_detail(),
        alwaysShowDetail: true,
      };
    case 'launcher:report':
      return {
        label: m.auth_device_launcher_report(),
        detail: m.auth_device_launcher_report_detail(),
        alwaysShowDetail: true,
      };
    case 'subject:read':
      return {
        label: m.auth_permission_description_subject_read(),
        detail: m.auth_permission_description_subject_read_detail(),
      };
    case 'access:grant':
      return {
        label: m.auth_permission_description_access_grant(),
        detail: m.auth_permission_description_access_grant_detail(),
      };
    case 'account:read':
      return {
        label: m.auth_permission_description_account_read(),
        detail: m.auth_permission_description_account_read_detail(),
      };
    case 'account:update':
      return {
        label: m.auth_permission_description_account_update(),
        detail: m.auth_permission_description_account_update_detail(),
      };
    case 'account:manage':
      return {
        label: m.auth_permission_description_account_manage(),
        detail: m.auth_permission_description_account_manage_detail(),
      };
    case 'account:delete':
      return {
        label: m.auth_permission_description_account_delete(),
        detail: m.auth_permission_description_account_delete_detail(),
      };
    case 'organization:create':
      return {
        label: m.auth_permission_description_organization_create(),
        detail: m.auth_permission_description_organization_create_detail(),
      };
    case 'gate:any':
      return {
        label: m.auth_permission_description_gate_any(),
        detail: m.auth_permission_description_gate_any_detail(),
      };
    case 'gate:vault':
      return {
        label: m.auth_permission_description_gate_vault(),
        detail: m.auth_permission_description_gate_vault_detail(),
      };
    case 'organization:membership':
      return {
        label: m.auth_permission_description_organization_membership(),
        detail: m.auth_permission_description_organization_membership_detail(),
      };
    default:
      return {
        unknown: true,
        label: m.auth_permission_description_unknown(),
        detail: m.auth_permission_description_unknown_detail(),
      };
  }
}

/** Keep exact tokens in action names even when two capabilities have the same label. */
export function permissionRemovalLabel(scope: string): string {
  return m.auth_permission_description_remove_exact({ permission: permissionDescription(scope).label, scope });
}
