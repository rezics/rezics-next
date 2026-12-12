// Both author-item writers use these aliases in one native Post snapshot.
// A reversible hold preserves the private locator. Only the disclosure read
// decides whether the saved revision can appear in the author's draft list.
export const draftLocatorDecision = `LEFT JOIN content.moderation_decision d
  ON d.route=p.route AND d.target_kind='post' AND d.target_id=p.post_id
    AND d.revision_id IS NULL AND d.security_revision=p.takedown_revision
    AND p.visibility='taken_down'`;

const draft = `(p.visibility='draft' OR d.prior_visibility='draft')
  AND p.availability='available' AND t.availability='available' AND r.availability='available'`;

export const draftLocatorColumns = `CASE WHEN ${draft} THEN 'draft' ELSE 'other' END AS draft_state,
  p.head_revision_id AS draft_revision_id,
  CASE WHEN ${draft}
    THEN convert_from(r.body,'UTF8')::jsonb #>> '{doc,attrs,lang}' ELSE NULL END AS draft_language`;
