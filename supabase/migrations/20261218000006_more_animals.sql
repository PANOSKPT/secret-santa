-- Three more animals to pick from: fox, owl and bunny.

alter table public.members
  drop constraint members_animal_check,
  add constraint members_animal_check check (animal in ('cat', 'reindeer', 'penguin', 'bear', 'fox', 'owl', 'bunny'));
