-- migrate:up
CREATE TRIGGER manuscript_publication_authority
AFTER INSERT OR UPDATE OF visibility,security_revision,availability,author_erased,head_revision_id ON content.manuscript
  FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

-- Avoid converting a full document to JSON just to extract its home.
CREATE FUNCTION content.bump_manuscript_revision_authority() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM core.bump_publication_authority(NEW.route / 16);
  RETURN NEW;
END;
$$;
CREATE TRIGGER manuscript_revision_publication_authority
AFTER INSERT OR UPDATE ON content.manuscript_revision
  FOR EACH ROW EXECUTE FUNCTION content.bump_manuscript_revision_authority();

CREATE TRIGGER manuscript_restriction_publication_authority
AFTER INSERT OR UPDATE OR DELETE ON content.manuscript_revision_restriction
  FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

-- migrate:down
-- Forward only. Publication passes must observe every manuscript invalidation.
