CREATE TABLE boards (
  id TEXT PRIMARY KEY,
  display_id TEXT NOT NULL UNIQUE,
  key_hash TEXT NOT NULL,
  config TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE stops (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  road TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  services TEXT NOT NULL DEFAULT '' -- comma list
);
CREATE INDEX idx_stops_name ON stops (lower(name));
CREATE INDEX idx_stops_road ON stops (lower(road));

-- Times are "HHMM" or NULL (unknown). Two directions at one stop keep the widest window.
CREATE TABLE route_times (
  stop TEXT NOT NULL,
  service TEXT NOT NULL,
  wd_first TEXT, wd_last TEXT,
  sat_first TEXT, sat_last TEXT,
  sun_first TEXT, sun_last TEXT,
  PRIMARY KEY (stop, service)
);

-- Directory load state.
CREATE TABLE meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
