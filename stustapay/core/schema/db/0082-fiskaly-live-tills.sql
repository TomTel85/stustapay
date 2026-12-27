-- migration: 0000082
-- requires: 0000081

-- Freeze the operator-approved register set before any provider requests.
alter table fiskaly_provisioning_job add column live_till_ids bigint[];
