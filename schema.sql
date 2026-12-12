-- One database holds every family. Safe to run more than once.
CREATE TABLE IF NOT EXISTS families (
  key TEXT PRIMARY KEY, title TEXT NOT NULL, secret TEXT NOT NULL, organizer TEXT NOT NULL, createdAt INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS people (
  family TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, "order" REAL DEFAULT 0,
  salt TEXT DEFAULT '', hash TEXT DEFAULT '', ver INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, lockUntil INTEGER DEFAULT 0,
  PRIMARY KEY (family, id)
);
CREATE TABLE IF NOT EXISTS items (
  family TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL, title TEXT NOT NULL, note TEXT DEFAULT '', price TEXT DEFAULT '',
  url TEXT DEFAULT '', store TEXT DEFAULT '', img TEXT DEFAULT '', "order" REAL DEFAULT 0,
  removed INTEGER DEFAULT 0, createdAt INTEGER DEFAULT 0, updatedAt INTEGER DEFAULT 0,
  PRIMARY KEY (family, id)
);
CREATE TABLE IF NOT EXISTS buys (
  family TEXT NOT NULL, id TEXT NOT NULL, item TEXT NOT NULL, owner TEXT NOT NULL, "by" TEXT NOT NULL, note TEXT DEFAULT '', at INTEGER DEFAULT 0,
  PRIMARY KEY (family, id)
);
CREATE INDEX IF NOT EXISTS buys_family_owner ON buys(family, owner);
CREATE INDEX IF NOT EXISTS items_family_owner ON items(family, owner);
