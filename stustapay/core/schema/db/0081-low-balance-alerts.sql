-- migration: 0000081
-- requires: 0000080

-- Legacy registrations keep receiving only the generic booking notification.
alter table customer_push_device add column low_balance_cents integer check (low_balance_cents > 0);
alter table customer_push_outbox add column crossed_threshold_cents integer;
