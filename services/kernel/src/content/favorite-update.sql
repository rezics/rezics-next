WITH written_at AS MATERIALIZED (SELECT clock_timestamp() AS at)
UPDATE content.favorite AS f
SET note = :note::nullable(text), audience = :audience::text, updated_at = GREATEST(f.updated_at, t.at),
    ranked_at = CASE WHEN :rank::nullable(timestamptz) IS NULL THEN f.ranked_at
                     ELSE GREATEST(t.at, :rank::nullable(timestamptz) + interval '1 microsecond') END
FROM written_at AS t
WHERE f.deleted_at IS NULL AND f.route = :route::integer AND f.account_id = :account_id::uuid AND f.favorite_id = :favorite_id::uuid;
