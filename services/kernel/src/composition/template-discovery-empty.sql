-- One partial-index existence probe per requested home, bounded by the native empty-page wave.
SELECT i.home
FROM unnest(:homes::integer[]) i(home)
WHERE NOT EXISTS (
  SELECT 1 FROM templates.creation_template t
  WHERE t.route >= i.home * 16 AND t.route < (i.home + 1) * 16
    AND t.visibility = 'public' AND t.realm_id IS NULL AND t.published IS NOT NULL AND NOT t.retired
);
