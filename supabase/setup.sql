create table if not exists public.store_products (
  id bigint primary key check (id > 0),
  name text not null,
  category text not null check (category in ('Desk', 'Home', 'Gadgets', 'Gifts')),
  price numeric(10, 2) not null check (price >= 0),
  emoji text not null,
  background text not null check (background ~ '^#[0-9A-Fa-f]{6}$'),
  badge text not null default '',
  description text not null,
  sort_order integer not null,
  image_url text not null default ''
);

alter table public.store_products
  add column if not exists image_url text not null default '';

create table if not exists public.store_content (
  id smallint primary key check (id = 1),
  content jsonb not null check (jsonb_typeof(content) = 'object')
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

alter table public.store_products enable row level security;
alter table public.store_content enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.store_products, public.store_content to anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.store_products, public.store_content to service_role;
revoke insert, update, delete on public.store_products, public.store_content from anon, authenticated;

drop policy if exists "Public can read store products" on public.store_products;
create policy "Public can read store products"
  on public.store_products for select to anon, authenticated
  using (true);

drop policy if exists "Public can read store content" on public.store_content;
create policy "Public can read store content"
  on public.store_content for select to anon, authenticated
  using (true);

drop policy if exists "Store admin can manage products" on public.store_products;
drop policy if exists "Store admin can manage content" on public.store_content;
drop function if exists public.is_store_admin();

create or replace function public.publish_store(p_products jsonb, p_content jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  item_order integer;
begin
  if p_products is null or p_content is null
    or jsonb_typeof(p_products) <> 'array'
    or jsonb_typeof(p_content) <> 'object' then
    raise exception 'Invalid store data';
  end if;

  delete from public.store_products where id is not null;

  for item, item_order in
    select value, (ordinality - 1)::integer
    from jsonb_array_elements(p_products) with ordinality as products(value, ordinality)
  loop
    insert into public.store_products
      (id, name, category, price, emoji, background, badge, description, sort_order, image_url)
    values
      ((item->>'id')::bigint, item->>'name', item->>'cat', (item->>'price')::numeric,
       coalesce(item->>'emoji', ''), item->>'bg', coalesce(item->>'tag', ''), item->>'desc',
       item_order, coalesce(item->>'imageUrl', ''));
  end loop;

  insert into public.store_content (id, content)
  values (1, p_content)
  on conflict (id) do update set content = excluded.content;
end
$$;

revoke all on function public.publish_store(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.publish_store(jsonb, jsonb) to service_role;

insert into public.store_products
  (id, name, category, price, emoji, background, badge, description, sort_order)
values
  (1, 'Hex Desk Organiser', 'Desk', 12, '🗂️', '#d9e5c9', 'BESTSELLER', 'Tidy up your setup', 0),
  (2, 'Cable Tidy Clips (4 pack)', 'Desk', 5, '🔗', '#e5d8c8', '', 'Keep cables under control', 1),
  (3, 'Mini Plant Pot', 'Home', 8, '🪴', '#d7e3d5', '', 'A home for tiny plants', 2),
  (4, 'Articulated Flexi Lizard', 'Gifts', 9, '🦎', '#dce3b9', 'POPULAR', 'A fun flexible desk buddy', 3),
  (5, 'Headphone Stand', 'Desk', 16, '🎧', '#d8d9e8', 'NEW', 'Give your headphones a home', 4),
  (6, 'Phone Stand', 'Gadgets', 7, '📱', '#e8d9c9', '', 'A handy viewing angle', 5),
  (7, 'Geometric Tea Light Holder', 'Home', 11, '🏮', '#e9d6c7', '', 'A little shape and glow', 6),
  (8, 'Custom Name Keyring', 'Gifts', 6, '🔑', '#d4e2e5', 'CUSTOM', 'Add a name or short word', 7)
on conflict (id) do nothing;

insert into public.store_content (id, content)
values (
  1,
  '{
    "heroTitle": "Ideas made<br> <em>real.</em>",
    "heroIntro": "Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",
    "customTitle": "Dream it.<br><em>We''ll print it.</em>",
    "customIntro": "Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we''ll see what we can make.",
    "storeName": "Woo Prints",
    "storeEmail": "hello@woo-prints.example"
  }'::jsonb
)
on conflict (id) do nothing;
