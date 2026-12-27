-- migration: 0000084
-- requires: 0000083

create table fiskaly_management_credential (
    environment text primary key check (environment in ('TEST', 'LIVE')),
    group_id uuid not null,
    credential_ciphertext text not null,
    updated_at timestamptz not null default now()
);
