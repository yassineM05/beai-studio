-- Runs once, when the Postgres volume is first created: the test database used
-- by `npm test` (never the development one).
CREATE DATABASE beai_test OWNER beai;
