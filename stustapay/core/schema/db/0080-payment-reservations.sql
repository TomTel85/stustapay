-- migration: 0000080
-- requires: 0000079

create index pending_receipts_idx on bon (id) where generated_at is null;

alter table ticket_voucher add column redeemed_at timestamptz;
update ticket_voucher tv set redeemed_at = now()
where exists (select from account a where a.id = tv.customer_account_id and a.user_tag_id is not null)
   or exists (select from account_tag_association_history h where h.account_id = tv.customer_account_id);

create index pending_topup_account_idx on pending_sumup_order
    (((order_content #>> '{}')::json ->> 'customer_account_id'))
    where status = 'pending' and order_type = 'topup';
