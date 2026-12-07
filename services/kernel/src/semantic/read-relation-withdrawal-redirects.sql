SELECT EXISTS (
  SELECT FROM unnest(:targets::uuid[]) AS targets(subject_id)
  JOIN semantic.redirect ON (redirect.route, redirect.subject_id) =
    (get_byte(uuid_send(targets.subject_id), 10) * 256 + get_byte(uuid_send(targets.subject_id), 11), targets.subject_id)
) AS has_history;
