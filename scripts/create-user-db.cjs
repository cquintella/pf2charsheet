#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { parseArgs } = require('node:util');
const { USER_SCHEMA_VERSION, USER_SCHEMA_SQL } = require('../electron/storage/user-schema.cjs');

const HELP = `Create an empty PF2e Manager user database with the current schema.

Usage:
  node scripts/create-user-db.cjs [--output <path>]
  npm run db:init-user -- [--output <path>]

Options:
  -o, --output <path>  SQLite file to create (default: USER_DB_PATH or user.db in the project root).
  -h, --help           Show this help.

The output contains tables and indexes only. No source database is read or migrated.
The destination directory must exist. Existing files are never overwritten.

Examples:
  npm run db:init-user
  npm run db:init-user -- --output /tmp/pf2e-empty-user.db`;

function main() {
  const { values } = parseArgs({
    options: {
      output: { type: 'string', short: 'o' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(HELP);
    return;
  }

  const output = path.resolve(values.output ?? process.env.USER_DB_PATH ?? path.join(__dirname, '..', 'user.db'));
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(schema);
    database.exec(USER_SCHEMA_SQL);
    database.exec(`PRAGMA user_version=${USER_SCHEMA_VERSION}`);

    const file = fs.openSync(output, 'wx', 0o600);
    fs.closeSync(file);
    try {
      database.prepare('VACUUM INTO ?').run(output);
    } catch (error) {
      fs.unlinkSync(output);
      throw error;
    }
    console.log(`Created empty user database at ${output}`);
  } finally {
    database.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error.code === 'EEXIST' ? `Destination already exists: ${error.path}` : error.message);
  process.exitCode = 1;
}
