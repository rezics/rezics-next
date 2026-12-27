-- migrate:up
-- A redirect into a keyword may start on any home. Include superseded edges
-- so a single existence probe never has to enumerate or resolve aliases.
CREATE INDEX redirect_target ON semantic.redirect (target) WHERE target IS NOT NULL;

-- migrate:down
DROP INDEX semantic.redirect_target;
