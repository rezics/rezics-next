-- One exact selected media home, one actor, and no more than twelve stored derivatives per object.
WITH input AS MATERIALIZED (
  SELECT selected.route, selected.media_id
  FROM unnest(:routes::integer[], :ids::uuid[]) AS selected(route, media_id)
)
SELECT m.media_id::text AS id, COALESCE(m.claimed_item_id, m.container_id)::text AS context_id,
       m.purpose, m.state, m.media_type,
       m.byte_count, m.actual_byte_count, m.created_at::text AS created_at,
       m.claimed_at::text AS claimed_at, m.erased, m.collection_pending, m.taken_down,
       (m.source_url IS NULL AND m.credit IS NULL AND m.provenance IS NULL) AS browser_reservation,
       jsonb_build_array(m.reservation_request_id, m.transaction_id, m.security_revision,
         m.media_episode, p.xmin::text, r.xmin::text, t.xmin::text,
         knowledge_document.xmin::text, knowledge_notebook.xmin::text,
         CASE WHEN knowledge_document.document_id IS NOT NULL
           THEN content.knowledge_document_eligible(knowledge_document.route, knowledge_document.document_id)
           ELSE false END)::text AS observation_json,
       (m.purpose = 'knowledge-image' AND knowledge_notebook.owner_account_id = m.uploader_id
         AND content.knowledge_document_eligible(m.route, knowledge_document.document_id)) IS TRUE AS related_knowledge,
       m.claimed_realm_id::text AS claimed_realm_id,
       (m.wiki_adopted OR m.claimed_realm_id IS NOT NULL OR (m.purpose IN ('zone-avatar','zone-header-artwork','blog-image') AND m.claimed_at IS NOT NULL)
          OR (m.claimed_item_id IS NOT NULL AND p.author_account_id IS DISTINCT FROM m.uploader_id)) AS former_uploader,
       CASE
         WHEN m.purpose = 'post-image' AND p.post_id IS NOT NULL THEN 'post'
         WHEN m.purpose = 'post-image' AND t.thread_id IS NOT NULL THEN 'thread'
         WHEN m.purpose IN ('realm-icon', 'realm-banner') THEN 'realm'
         WHEN m.purpose = 'avatar' AND m.container_id = m.uploader_id THEN 'account'
         ELSE NULL
       END AS container_kind,
       CASE
         WHEN p.visibility = 'taken_down' OR t.visibility = 'taken_down' THEN 'taken_down'
         ELSE COALESCE(p.visibility, t.visibility)
       END AS container_visibility,
       CASE
         WHEN p.post_id IS NOT NULL AND p.availability = 'erased' THEN 'erased'
         WHEN p.post_id IS NOT NULL THEN r.availability
         WHEN t.thread_id IS NOT NULL THEN 'available'
         ELSE NULL
       END AS container_availability,
       COALESCE(p.thread_id, t.thread_id)::text AS thread_id, t.interactive_pilot,
       COALESCE(variant_list.items, '[]'::jsonb)::text AS variants_json
FROM input i
CROSS JOIN LATERAL (
  SELECT media.route, media.media_id, media.container_id, media.uploader_id,
         media.purpose, media.state, media.media_type, media.byte_count,
         media.actual_byte_count, media.created_at, media.claimed_at, media.erased,
         media.collection_pending, media.taken_down, media.claimed_realm_id, media.wiki_adopted,
         media.claimed_item_id, media.reservation_request_id, media.transaction_id,
         media.security_revision, media.xmin::text AS media_episode,
         media.source_url, media.credit, media.provenance
  FROM content.media AS media
  WHERE media.route = i.route AND media.media_id = i.media_id
    AND NOT media.trashed AND media.uploader_id = :uploader_id::uuid
) AS m
LEFT JOIN content.post AS p
  ON m.purpose = 'post-image'
 AND p.route = m.route
 AND p.post_id = COALESCE(m.claimed_item_id, m.container_id)
LEFT JOIN content.revision AS r
  ON r.route = p.route AND r.thread_id = p.thread_id
 AND r.post_id = p.post_id AND r.revision_id = p.head_revision_id
LEFT JOIN content.thread AS t
  ON m.purpose = 'post-image'
 AND t.route = m.route
 AND t.thread_id = CASE WHEN m.claimed_item_id IS NULL THEN COALESCE(p.thread_id, m.container_id) ELSE p.thread_id END
LEFT JOIN content.knowledge_document AS knowledge_document
  ON m.purpose = 'knowledge-image' AND knowledge_document.route = m.route
 AND knowledge_document.document_id = m.container_id
LEFT JOIN content.knowledge_notebook AS knowledge_notebook
  ON knowledge_notebook.route = knowledge_document.route
 AND knowledge_notebook.notebook_id = knowledge_document.notebook_id
 AND knowledge_notebook.owner_account_id = m.uploader_id
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object(
           'format', selected.format,
           'width', selected.width,
           'height', selected.height,
           'mediaType', selected.media_type,
           'byteCount', selected.byte_count,
           'sha256', selected.sha256, 'episode', selected.episode
         ) ORDER BY selected.format, selected.width) AS items
  FROM (
    SELECT v.format, v.width, v.height, v.media_type, v.byte_count, v.sha256, v.xmin::text AS episode
    FROM content.media_variant AS v
    WHERE v.route = m.route AND v.media_id = m.media_id
    ORDER BY v.format, v.width
    LIMIT 12
  ) AS selected
) AS variant_list ON true
ORDER BY m.media_id;
