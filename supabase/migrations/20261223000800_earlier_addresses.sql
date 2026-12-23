-- The age lock also covers addresses a locked account used before: changing the address and leaving is no way to come back older.

-- Whose earlier address it is, while that account exists: an appeal, a birthday or the guardian's deletion lifts it too.
-- Null once the account is gone; nothing then links the hash to anyone.
alter table private.age_locked_addresses add column user_id uuid references private.profiles (id) on delete set null;
create index age_locked_addresses_user on private.age_locked_addresses (user_id) where user_id is not null;

-- The oldest band that may join with an address of this account; null when leaving locks nothing. Set for a child, and for an
-- adult whom a store age signal lowered to teen.
create function private.age_lock_band(p private.profiles) returns private.age_band
language sql stable set search_path = '' as $$
  select case when private.band_now(p) = 'child' or (private.band_now(p) = 'teen' and p.band_before_signal = 'adult') then private.band_now(p) end
$$;

-- Runs inside the auth service's change of address, which must neither fail nor answer differently because of this.
-- Only what the account is now counts: somebody who is lowered later, after changing the address, keeps the earlier one free, because
-- closing that would mean keeping the earlier addresses of every adult.
create or replace function private.after_address_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.reports set subject_email = new.email where subject_id = new.id;
  -- 12 months from the day the address is given up, as when the account is left.
  insert into private.age_locked_addresses as a (email_hash, max_band, user_id)
  select private.email_hash(old.email), private.age_lock_band(p), p.id from private.profiles p
  where p.id = new.id and private.age_lock_band(p) is not null and private.email_hash(old.email) <> private.email_hash(new.email)
  on conflict (email_hash) do update set created_at = now(), max_band = least(a.max_band, excluded.max_band),
    -- A stricter lock that another account left there is not this one's to lift.
    user_id = case when a.max_band < excluded.max_band then a.user_id else excluded.user_id end;
  return null;
end $$;

-- The locks on earlier addresses follow the account: gone after an accepted appeal or the birthday, stricter after a lower signal.
create function private.after_band_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v private.age_band := private.age_lock_band(new);
begin
  if v is null then
    delete from private.age_locked_addresses where user_id = new.id;
  else
    update private.age_locked_addresses set max_band = v where user_id = new.id and max_band <> v;
  end if;
  return null;
end $$;
create trigger band_changed after update of age_band, band_before_signal on private.profiles for each row
  when (old.age_band is distinct from new.age_band or old.band_before_signal is distinct from new.band_before_signal)
  execute function private.after_band_changed();

-- As before, and: the address cannot change meanwhile, and locks on earlier addresses go when leaving locks nothing.
create or replace function private.delete_account(p_user uuid, p_keep_age_lock boolean default true) returns void
language plpgsql volatile set search_path = '' as $$
declare v_lock private.age_band;
begin
  perform private.lock_with_related(array[p_user]);
  perform 1 from auth.users where id = p_user for update;
  if p_keep_age_lock then select private.age_lock_band(p) into v_lock from private.profiles p where p.id = p_user; end if;
  if v_lock is null then
    delete from private.age_locked_addresses where user_id = p_user;
  else
    insert into private.age_locked_addresses as a (email_hash, max_band)
    select private.email_hash(email), v_lock from auth.users where id = p_user and email is not null
    union select email_hash, v_lock from private.enrollments where child_id = p_user and v_lock = 'child'
    on conflict (email_hash) do update set created_at = now(), max_band = least(a.max_band, excluded.max_band);
  end if;
  perform private.withdraw_consent(null, p_user);
  delete from private.answers where author_id = p_user;
  delete from private.letters where sender_id = p_user;
  -- Letters to this person that their writer had already deleted have no reader left.
  delete from private.letters l where recipient_id = p_user
    and not exists (select 1 from private.mailbox m where m.letter_id = l.id and m.owner_id <> p_user and not m.removed);
  -- Sessions, profile and everything that belongs to it go with the auth user.
  delete from auth.users where id = p_user;
end $$;
