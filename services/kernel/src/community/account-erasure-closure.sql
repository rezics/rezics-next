-- Exact probes, including both extremes of the retained range. No negative
-- predicate walks every retained ban to prove the absence of ordinary work.
WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route, :account_id::uuid AS id)
SELECT
  EXISTS (SELECT FROM community.member_locator WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM community.member_locator_pending WHERE account_id = i.id) AS memberships,
  EXISTS (SELECT FROM community.revision_locator WHERE route = i.route AND account_id = i.id) AS revisions,
  EXISTS (SELECT FROM community.party_locator WHERE route = i.route AND account_id = i.id AND NOT retained)
    AS records,
  EXISTS (SELECT FROM content.notice WHERE route = i.route AND recipient_id = i.id)
    OR EXISTS (SELECT FROM content.notice_seen WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.notice_finalization WHERE route = i.route AND recipient_id = i.id)
    OR EXISTS (SELECT FROM content.thread_watch WHERE route = i.route AND watcher_account_id = i.id)
    OR EXISTS (SELECT FROM content.publication_watch WHERE route = i.route AND watcher_account_id = i.id)
    OR EXISTS (SELECT FROM content.thread_reading_position WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.thread_read_frontier WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.discussion_list WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.discussion_view WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.conversation_notice_mute WHERE route = i.route AND account_id = i.id)
    OR EXISTS (SELECT FROM content.report_outcome_delivery WHERE route = i.route AND recipient_id = i.id) AS notices,
  EXISTS (SELECT FROM access.erasure_late_item WHERE route = i.route AND account_id = i.id
    AND participant = 'community' AND resolved_at IS NULL) AS late,
  (SELECT due_at::text FROM community.party_locator p
   WHERE route = i.route AND account_id = i.id AND kind = 'ban_actor' ORDER BY p.due_at LIMIT 1) AS earliest,
  (SELECT due_at::text FROM community.party_locator p
   WHERE route = i.route AND account_id = i.id AND kind = 'ban_actor' ORDER BY p.due_at DESC LIMIT 1) AS latest
FROM input i LIMIT 1;
