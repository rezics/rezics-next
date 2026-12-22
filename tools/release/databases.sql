-- First boot of a new, private cluster only. PostgreSQL receives these from database.env.
\set ON_ERROR_STOP on
\getenv account_password ACCOUNT_PASSWORD
\getenv platform_password PLATFORM_PASSWORD
\getenv kernel_password KERNEL_PASSWORD
\getenv vault_password VAULT_PASSWORD
CREATE ROLE account LOGIN PASSWORD :'account_password';
CREATE ROLE platform LOGIN PASSWORD :'platform_password';
CREATE ROLE kernel LOGIN PASSWORD :'kernel_password';
CREATE ROLE vault LOGIN PASSWORD :'vault_password';
CREATE DATABASE account OWNER account;
CREATE DATABASE platform OWNER platform;
CREATE DATABASE kernel OWNER kernel;
CREATE DATABASE vault OWNER vault;
REVOKE CONNECT ON DATABASE account FROM PUBLIC;
REVOKE CONNECT ON DATABASE platform FROM PUBLIC;
REVOKE CONNECT ON DATABASE kernel FROM PUBLIC;
REVOKE CONNECT ON DATABASE vault FROM PUBLIC;
GRANT CONNECT ON DATABASE account TO account;
GRANT CONNECT ON DATABASE platform TO platform;
GRANT CONNECT ON DATABASE kernel TO kernel;
GRANT CONNECT ON DATABASE vault TO vault;
