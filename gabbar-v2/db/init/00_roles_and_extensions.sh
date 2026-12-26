#!/bin/sh
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  -- Enable query telemetry extension
  CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

  -- Create least-privilege runtime application role (no SUPERUSER, no CREATEDB, no DDL)
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_DB_USER}') THEN
      EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', '${APP_DB_USER}', '${APP_DB_PASSWORD}');
    ELSE
      EXECUTE format('ALTER ROLE %I WITH PASSWORD %L', '${APP_DB_USER}', '${APP_DB_PASSWORD}');
    END IF;
  END
  \$\$;

  -- Tighten default public schema privileges (defense in depth)
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  GRANT CONNECT ON DATABASE "${POSTGRES_DB}" TO "${APP_DB_USER}";
  GRANT USAGE ON SCHEMA public TO "${APP_DB_USER}";

  -- Automatically grant DML-only rights on any tables/views/sequences created by migration admin
  ALTER DEFAULT PRIVILEGES FOR ROLE "${POSTGRES_USER}" IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${APP_DB_USER}";

  ALTER DEFAULT PRIVILEGES FOR ROLE "${POSTGRES_USER}" IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO "${APP_DB_USER}";
EOSQL
