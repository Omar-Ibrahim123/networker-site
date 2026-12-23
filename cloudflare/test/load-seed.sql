-- 500 blank test badges for load.mjs (test copy only, see .github/workflows/load-test-badges.yml).
INSERT OR IGNORE INTO events (id, name, created_at, started_at, updated_at) VALUES ('loadtest', 'Load test', '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z');
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
  INSERT OR IGNORE INTO codes (code, event_id) SELECT 'LT' || printf('%04d', i), 'loadtest' FROM n;
