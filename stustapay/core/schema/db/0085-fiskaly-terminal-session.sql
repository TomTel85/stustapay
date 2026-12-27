-- migration: 0000085
-- requires: 0000084

-- A Headwind token can exist before the device has contacted the terminal API.
create table fiskaly_terminal_session (
    till_id bigint primary key references till(id) on delete cascade,
    terminal_id bigint not null references terminal(id) on delete cascade,
    session_uuid uuid not null
);
