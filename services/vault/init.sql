-- Used only by the PostgreSQL image on first initialization.
\getenv vault_password VAULT_DB_PASSWORD
CREATE ROLE vault LOGIN PASSWORD :'vault_password';
CREATE DATABASE vault OWNER vault;
