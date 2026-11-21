-- migration: 0000079
-- requires: 0000078

alter table ordr add column notification_reference uuid;
alter table ordr alter column notification_reference set default gen_random_uuid();
create unique index ordr_notification_reference_idx on ordr(notification_reference) where notification_reference is not null;

create table customer_push_device (
    session_id bigint primary key references customer_session(id) on delete cascade,
    push_token text not null,
    portal_url text not null,
    enabled boolean not null
);

create table customer_push_outbox (
    order_id bigint not null references ordr(id) on delete cascade,
    session_id bigint not null references customer_push_device(session_id) on delete cascade,
    created_at timestamptz not null default now(),
    attempts integer not null default 0,
    next_attempt timestamptz not null default now(),
    receipt_id text,
    primary key (order_id, session_id)
);
