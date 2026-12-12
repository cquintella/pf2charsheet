const USER_SCHEMA_VERSION = 2;

const USER_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS main.sources (
    name TEXT PRIMARY KEY COLLATE NOCASE,
    edition TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS main.catalog_deletions (
    table_name TEXT NOT NULL,
    entity_key TEXT NOT NULL,
    PRIMARY KEY (table_name, entity_key)
  );
  CREATE TABLE IF NOT EXISTS main.preferences (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

module.exports = { USER_SCHEMA_VERSION, USER_SCHEMA_SQL };
