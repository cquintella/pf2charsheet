![PF2ECharSheet](docs/banner.jpg)

> **[Leia em Português (PT-BR)](README-PT.md)**

# Pathfinder Character Manager 2eR

Desktop and web character manager for **Pathfinder 2e Remaster**, built with React, TypeScript, Electron, and SQLite.

## Key Features

- **ABC Character Creator**: Step-by-step wizard for Ancestry, Background, Class, Level 1 Free Boosts, and Initial Trained Skills (with automatic background/class skill calculation and overlap compensation).
- **Character Sheet & Level Progression (1–20)**:
  - **Combat**: Session HP tracking, conditions, shield block/AC, and melee/ranged Strikes.
  - **Skills**: 16 core skills + custom **Lore** skills with T/E/M/L proficiency ranks.
  - **Feats**: Ancestry, Class, General, Skill, and optional Free Archetype slots with prerequisite checks and Archetype/Multiclass/Dedication filters.
  - **Spells**: Spell Attack, Spell DC, Spell Slots (1–10), Linked Spellbook, and Signature Spells.
  - **Inventory & Bulk**: Equipment catalog, coins, equipped armor/shield automation, and Bulk calculation (`5 + STR` encumbered / `10 + STR` max).
  - **Companions**: Animal companions, familiars, eidolons, and constructs.
  - **Level Progression**: 1–20 planner with partial attribute boosts (`+4` and above), level-capped skill increases (`3+/7+/15+`), and configurable HP progression (PF2e standard, rounded-up average, or per-level die roll).
- **Spellbook Builder & Compendiums**: Searchable compendium browser for Spells, Feats, and Equipment, plus a dedicated Spellbook Builder with tarot card printing and JSON export.
- **Export & Import**: Export characters to fillable Pathfinder 2e PDF (with embedded portrait) or `.pf2char.json`, and import `.json` character files.
- **Bilingual UI**: Switchable between English and Portuguese (`pt-BR`), with Light, Dark, and Navy themes.

## Development Setup

Requires **Node.js 22.13+** with `node:sqlite` available.

```sh
npm install
npm run dev
```

Installation creates `pf2e.db` with the required schema if it does not exist yet. The command is idempotent and preserves existing characters, spellbooks, and compendiums. To initialize manually:

```sh
npm run db:init
```

All data stays local and is excluded from Git:

- `pf2e.db`: distributed catalog, opened read-only by the application.
- `user.db`: characters, spellbooks, preferences, homebrew, catalog overrides and deletions.
- Personal portraits and plugins remain in separate directories.

Web and Electron share the same backend. In development, `user.db` lives beside
`pf2e.db`; packaged Electron uses `userData`. Vite accepts `SQLITE_DB_PATH` and
`USER_DB_PATH` overrides. Close the application before backing up `user.db` and the
portrait/plugin directories. With active connections, SQLite may keep recent writes
in `user.db-wal`, so copying only the `.db` while running is not a complete backup.

To create a new database containing only the user schema, run:

```sh
npm run db:init-user -- --output /tmp/pf2e-empty-user.db
```

The script creates empty tables and indexes without importing or migrating any data.
Without `--output`, it uses `USER_DB_PATH` or `user.db` in the project root. It refuses
to overwrite an existing file.

### Homebrew and overrides

**Ancestries and backgrounds** supports creating and editing ancestries, heritages
and backgrounds. Existing equipment, feat, spell and creature editors use the same
user overlay. Homebrew receives its own ID; edits to distributed content keep the
original ID and override it. Deletions survive catalog updates. Existing character
sheets retain their saved content snapshots.

### Migration

First launch migrates legacy characters, spellbooks, sources and entries with custom
IDs. Existing v1 user databases receive a `user.db.pre-overlay.bak` backup. Saves from
the old web backend are reconciled by update timestamp. Original data is retained.

Catalog replacement preserves the first legacy snapshot as `pf2e.db.pre-user-overlay.bak`
and the previous catalog as `pf2e.db.bak`. **TODO: pre-existing edits to official IDs
cannot be identified automatically without their original catalog revision.** They
remain in the legacy catalog/backup; automatic override preservation applies to edits
made through the new user overlay.

Legacy `preferences.json` is imported without replacing preferences already in
`user.db`, and the old file is retained. Current-origin `localStorage` values migrate
when used; values from other old ports cannot be recovered automatically. The browser
retains a local copy for replaying pending writes; `user.db` is the authoritative store.

## Compendium Data

On a fresh database, `npm install` also attempts to download the [Foundry PF2e](https://github.com/foundryvtt/pf2e) repository at revision `52dfeee703b887237f5e454747bcae45b136f9af` and import its JSON data. If the download fails, the empty database is preserved and instructions are printed to retry. Existing populated databases are not overwritten automatically.

To import or update manually:

```sh
npm run db:import-foundry
```

To use a local Foundry checkout without downloading again:

```sh
npm run db:import-foundry -- --source=/path/to/pf2e
```

You can also set `FOUNDRY_SOURCE_DIR`, `--db=/path/to/db.sqlite`, or `SQLITE_DB_PATH`. Imports update compendium entries by ID while preserving characters and spellbooks.

The importer covers ancestries, heritages, backgrounds, classes, feats, spells, equipment, actions, conditions, and deities. Foundry code and data carry their own license and attribution terms; refer to the upstream repository before redistributing them.

## Building Desktop Binaries

```sh
npm run build       # TypeScript check + Vite production bundle
npm run dist:all    # Prepare clean compendium DB + build Electron packages (macOS, Windows, Linux)
```

## Support & Donations

If this project helps your Pathfinder 2e table, consider supporting its development:

- **Pix**: `caquintella@gmail.com` (R$ 10 suggested)
- **PayPal**: `caquintella@gmail.com` ($2 suggested)

### Installable portraitdb plugin

Open **Settings → portraitdb plugin → Install or update package (.zip)**.
Successful installation enables **portraitdb — Gallery** in navigation.

The ZIP root must contain `manifest.json` with `id: "portraitdb"`, `formatVersion: 1`
and a three-part numeric `version`, plus `portraits.json`, `LICENSE`, and `portraits/`.
Catalog entries contain `path` (relative, starting with `portraits/`), `species`, `sex`,
and `className`. Images may be PNG, JPEG or WebP. Limits: 512 MB ZIP, 1 GB extracted,
20 MB per file. Scripts, symbolic links and traversal paths are rejected.

Electron stores packages in `userData/plugins/portraitdb` and personal images separately
in `userData/personal-portraits`. Vite uses `.local-data/`. Updates keep personal images
and retain the previous package in `portraitdb-backup-*`.

To build a package using Node and Python 3:

```sh
node scripts/package-portraitdb.cjs --help
node scripts/package-portraitdb.cjs ../portraitdb 1.0.0 /path/to/LICENSE /tmp/portraitdb-1.0.0.zip
```

The packager accepts JSON or the legacy TypeScript catalog, excludes personal portraits,
and refuses to overwrite an existing ZIP. Supply the actual image distribution license.
