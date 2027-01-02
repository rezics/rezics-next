SELECT
  EXISTS(SELECT FROM content.page WHERE route=:route::integer AND owner_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.page_team WHERE account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.blog_comment WHERE author_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.blog_article WHERE author_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.blog_revision WHERE editor_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.manuscript WHERE route=:route::integer AND author_account_id=:account_id::uuid
    AND (NOT author_erased OR availability<>'erased')) OR
  EXISTS(SELECT 1 FROM content.manuscript_title_locator WHERE route=:route::integer AND editor_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.benchmark_sponsor_call WHERE account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.benchmark_sponsor_call WHERE operator_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.benchmark_sponsor_day WHERE scope_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.knowledge_memo_views WHERE route=:route::integer AND owner_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.knowledge_memo WHERE route=:route::integer AND owner_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.knowledge_table WHERE route=:route::integer AND owner_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.account_erasure_progress WHERE route=:route::integer AND account_id=:account_id::uuid
    AND cardinality(authored_page)>0) OR
  EXISTS(SELECT FROM content.post WHERE author_account_id=:account_id::uuid
    AND ((availability='available' AND NOT author_erased)
      OR (availability='erased' AND purge_started_at IS NULL AND NOT purge_completed))) OR
  EXISTS(SELECT 1 FROM content.author_item WHERE route=:route::integer AND author_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.reaction WHERE route=:route::integer AND actor_account_id=:account_id::uuid LIMIT 1) OR
  EXISTS(SELECT FROM content.reaction_contribution WHERE actor_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.subject_reactor WHERE actor_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.reaction_liked_version WHERE route=:route::integer AND actor_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.community_poll_ballot_locator WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.publication_frequency_shadow_locator WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.report_reporter WHERE route=:route::integer AND reporter_account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.report_outcome_delivery WHERE route=:route::integer AND recipient_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.feed_inbox WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.favorite WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.thread_reading_position WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.thread_read_frontier WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.discussion_list WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.discussion_view WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.notice WHERE route=:route::integer AND recipient_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.notice_finalization WHERE route=:route::integer AND recipient_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.notice_seen WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.notice_seen_command WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.thread_watch WHERE route=:route::integer AND watcher_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.publication_watch WHERE route=:route::integer AND watcher_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.publication_watch_choice WHERE route=:route::integer AND watcher_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.conversation_notice_mute WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.report WHERE reporter_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.community_poll_ballot WHERE account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.moderation_appeal WHERE appellant_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.moderation_appeal WHERE resolver_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.moderation_decision WHERE decider_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.operation WHERE initiator_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.operation WHERE author_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.operation WHERE actor_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.operation WHERE original_operator_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.operation WHERE split_part(actor_requested_by, ':'::text, 4)=:account_id::uuid::text) OR
  EXISTS(SELECT FROM content.file_inventory WHERE owner_kind='account' AND owner_id=:account_id::uuid) OR
  EXISTS(SELECT 1 FROM content.party_locator WHERE route=:route::integer AND account_id=:account_id::uuid)
  AS residual,
  -- Distinguish retained case targets and other recipients' tombstone references
  -- from staff records whose native disposition has not been proved.
  EXISTS(SELECT FROM content.report WHERE target_kind='account' AND target_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.notice WHERE actor_id=:account_id::uuid) AS referenced,
  EXISTS(SELECT FROM content.report_assignment WHERE route=:route::integer AND account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.report WHERE resolved_by=:account_id::uuid) OR
  EXISTS(SELECT FROM content.report_triage WHERE actor_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.report_triage WHERE assignee_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.report_triage WHERE offered_to=:account_id::uuid) AS report_staff,
  EXISTS(SELECT FROM content.post WHERE author_account_id=:account_id::uuid
    AND availability='erased' AND NOT purge_completed) AS purging,
  EXISTS(SELECT FROM content.media WHERE uploader_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.authored_field WHERE author_account_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.account_upload WHERE route=:route::integer AND account_id=:account_id::uuid) AS uploads,
  EXISTS(SELECT FROM access.erasure_late_item WHERE route=:route::integer AND account_id=:account_id::uuid
    AND participant IN ('content','delivery') AND resolved_at IS NULL) AS late,
  EXISTS(SELECT FROM content.file_resource WHERE owner_kind='account' AND owner_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.file_usage WHERE owner_kind='account' AND owner_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.file_binding WHERE contributor_id=:account_id::uuid) OR
  EXISTS(SELECT FROM content.file_contribution WHERE contributor_id=:account_id::uuid) AS storage;
