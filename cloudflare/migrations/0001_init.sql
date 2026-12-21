-- NetWorker on Cloudflare D1.
-- Events hold running totals so the live dashboard reads one row plus a few quarter-hour rows.
CREATE TABLE events (
  id          TEXT PRIMARY KEY,           -- used in addresses: net-worker.ca/<id>/live
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  started_at  TEXT NOT NULL,              -- reset by "Reset whole event"
  updated_at  TEXT NOT NULL,
  ended_at    TEXT,                       -- set by "End event"
  live_names  INTEGER NOT NULL DEFAULT 0, -- 1 shows first names on /live
  claimed     INTEGER NOT NULL DEFAULT 0,
  connections INTEGER NOT NULL DEFAULT 0,
  v_owner     INTEGER NOT NULL DEFAULT 0,
  v_paired    INTEGER NOT NULL DEFAULT 0,
  v_public    INTEGER NOT NULL DEFAULT 0
);

-- Every badge that exists, and the event it's handed out at (a badge can move to a later event).
CREATE TABLE codes (
  code     TEXT PRIMARY KEY,
  event_id TEXT REFERENCES events(id)
);
CREATE INDEX codes_event ON codes(event_id);

-- A paired badge's profile. owner_hash is a hash of the key kept on the owner's phone.
CREATE TABLE profiles (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  headline    TEXT NOT NULL DEFAULT '',
  org         TEXT NOT NULL DEFAULT '',
  looking_for TEXT NOT NULL DEFAULT '',
  links       TEXT NOT NULL DEFAULT '{}',
  photo       TEXT NOT NULL DEFAULT '',
  owner_hash  TEXT NOT NULL,
  claimed_at  TEXT NOT NULL,
  consent_at  TEXT NOT NULL,
  updated_at  TEXT
);

-- One side of a connection, with the owner's private note.
CREATE TABLE connections (
  owner    TEXT NOT NULL,
  other    TEXT NOT NULL,
  how      TEXT NOT NULL,                 -- 'you' tapped them, or 'them' tapped you
  saved_at TEXT NOT NULL,
  note     TEXT NOT NULL DEFAULT '',
  note_at  TEXT,
  PRIMARY KEY (owner, other)
);
CREATE INDEX connections_other ON connections(other);

-- Event totals detail. Badge codes and times only, never names or notes.
CREATE TABLE claims (
  event_id TEXT NOT NULL,
  code     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (event_id, code)
);
CREATE TABLE pairs (
  event_id TEXT NOT NULL,
  pair     TEXT NOT NULL,                 -- the two codes, sorted, joined by '-'
  a        TEXT NOT NULL,
  b        TEXT NOT NULL,
  at       TEXT NOT NULL,
  q        INTEGER NOT NULL,              -- start of its quarter hour, in ms
  PRIMARY KEY (event_id, pair)
);
CREATE TABLE quarters (
  event_id TEXT NOT NULL,
  q        INTEGER NOT NULL,
  n        INTEGER NOT NULL,
  PRIMARY KEY (event_id, q)
);
-- First names of recent connections, only written when the event has live_names on.
CREATE TABLE recent (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  a_name   TEXT NOT NULL,
  b_name   TEXT NOT NULL,
  ca       TEXT NOT NULL,
  cb       TEXT NOT NULL,
  at       TEXT NOT NULL
);
CREATE INDEX recent_event ON recent(event_id, id);
