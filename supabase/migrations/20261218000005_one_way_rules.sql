-- A 'force' rule is one way: a buys for b. Two of them, each way, make a pair who buy for each other.
-- A 'block' rule works both ways, so it is still stored once, with a < b.

alter table public.pair_rules
  drop constraint pair_rules_check,
  add constraint pair_rules_check check (a <> b and (type = 'force' or a < b));

insert into public.pair_rules (a, b, type)
select b, a, 'force' from public.pair_rules where type = 'force'
on conflict do nothing;

-- A new rule replaces any rule of the other kind between the same two people.
create or replace function public.save_rule(p_a uuid, p_b uuid, p_type text) returns void
language sql security definer set search_path = '' as $$
  delete from public.pair_rules
  where least(a, b) = least(p_a, p_b) and greatest(a, b) = greatest(p_a, p_b) and type <> p_type;
  insert into public.pair_rules (a, b, type)
  values (
    case p_type when 'force' then p_a else least(p_a, p_b) end,
    case p_type when 'force' then p_b else greatest(p_a, p_b) end,
    p_type)
  on conflict do nothing;
$$;

-- Removes the rule that p_a buys for p_b, or that keeps the two apart.
create or replace function public.delete_rule(p_a uuid, p_b uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.pair_rules where (a, b) = (p_a, p_b) or (type = 'block' and (a, b) = (p_b, p_a))
$$;
