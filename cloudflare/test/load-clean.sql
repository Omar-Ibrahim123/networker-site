-- Removes everything load-seed.sql and load.mjs made.
DELETE FROM connections WHERE owner IN (SELECT code FROM codes WHERE event_id = 'loadtest');
DELETE FROM profiles WHERE code IN (SELECT code FROM codes WHERE event_id = 'loadtest');
DELETE FROM claims WHERE event_id = 'loadtest';
DELETE FROM pairs WHERE event_id = 'loadtest';
DELETE FROM quarters WHERE event_id = 'loadtest';
DELETE FROM recent WHERE event_id = 'loadtest';
DELETE FROM codes WHERE event_id = 'loadtest';
DELETE FROM events WHERE id = 'loadtest';
