-- Host's settings for the "By company" table in the report. Plain text, one entry per line.
ALTER TABLE events ADD COLUMN sponsors TEXT NOT NULL DEFAULT '';       -- company names to mark as sponsors
ALTER TABLE events ADD COLUMN company_names TEXT NOT NULL DEFAULT '';  -- "University of Waterloo = UWaterloo, UW"
