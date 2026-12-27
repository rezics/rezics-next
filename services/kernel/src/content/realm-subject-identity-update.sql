UPDATE content.realm_subject_candidate
SET terminal_id = :terminal::nullable(uuid),
    identity_epoch = :identity_epoch::nullable(bigint),
    discussion_type = :discussion_type::nullable(text)
WHERE route = :route::integer AND realm_id = :realm::uuid
  AND original_id = :original::uuid AND thread_id = :thread::uuid
  AND active AND live = :live::boolean
  AND source_epoch = :epoch::integer AND source_position = :position::bigint
  AND board_id = :board::uuid AND kind = :kind::text
  AND opening_id = :opening::uuid AND revision_id = :revision::uuid
  AND terminal_id IS NOT DISTINCT FROM :prior_terminal::nullable(uuid)
  AND identity_epoch IS NOT DISTINCT FROM :prior_epoch::nullable(bigint)
  AND discussion_type IS NOT DISTINCT FROM :prior_type::nullable(text);
