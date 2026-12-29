-- migration: 0000087
-- requires: 0000086

-- One bounded record per device. A rotated session must send its own heartbeat.
create table terminal_heartbeat (
    terminal_id bigint primary key references terminal(id) on delete cascade,
    session_uuid uuid not null,
    last_heartbeat_at timestamptz not null
);
