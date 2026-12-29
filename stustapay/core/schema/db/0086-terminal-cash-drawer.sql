-- migration: 0000086
-- requires: 0000085

-- NULL keeps the device's local preference.
alter table terminal add column cash_drawer_enabled boolean;
