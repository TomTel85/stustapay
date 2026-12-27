-- migration: 0000083
-- requires: 0000082

create table booking_report (
    order_id bigint primary key references ordr(id) on delete cascade,
    reason text not null check (reason in ('wrong_amount', 'duplicate', 'missing_item', 'missing_deposit', 'other')),
    note text check (length(note) between 1 and 500),
    status text not null default 'open' check (status in ('open', 'in_review', 'resolved')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by bigint references usr(id) on delete set null,
    check (reason <> 'other' or note is not null)
);
