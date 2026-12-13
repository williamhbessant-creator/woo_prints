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

create table if not exists public.store_orders (
  checkout_session_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_status text not null check (payment_status = 'paid'),
  amount_total bigint not null check (amount_total >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null
);

create index if not exists store_orders_user_created_idx
  on public.store_orders (user_id, created_at desc);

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
alter table public.store_orders enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.store_products, public.store_content to anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.store_products, public.store_content to service_role;
revoke insert, update, delete on public.store_products, public.store_content from anon, authenticated;
revoke all on public.store_orders from anon, authenticated;
grant select on public.store_orders to authenticated;
grant select, insert, update on public.store_orders to service_role;

drop policy if exists "Public can read store products" on public.store_products;
create policy "Public can read store products"
  on public.store_products for select to anon, authenticated
  using (true);

drop policy if exists "Public can read store content" on public.store_content;
create policy "Public can read store content"
  on public.store_content for select to anon, authenticated
  using (true);

drop policy if exists "Customers can read their own orders" on public.store_orders;
create policy "Customers can read their own orders"
  on public.store_orders for select to authenticated
  using ((select auth.uid()) = user_id);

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

  for item, item_order in
    select value, (ordinality - 1)::integer
    from jsonb_array_elements(p_products) with ordinality as products(value, ordinality)
  loop
    insert into public.store_products
      (id, name, category, price, emoji, background, badge, description, sort_order, image_url)
    values
      ((item->>'id')::bigint, item->>'name', item->>'cat', (item->>'price')::numeric,
       coalesce(item->>'emoji', ''), item->>'bg', coalesce(item->>'tag', ''), item->>'desc',
       item_order, coalesce(item->>'imageUrl', ''))
    on conflict (id) do update set
      name = excluded.name,
      category = excluded.category,
      price = excluded.price,
      emoji = excluded.emoji,
      background = excluded.background,
      badge = excluded.badge,
      description = excluded.description,
      sort_order = excluded.sort_order,
      image_url = excluded.image_url;
  end loop;

  delete from public.store_products
  where id is not null
    and not exists (
      select 1
      from jsonb_array_elements(p_products) as product(value)
      where (value->>'id')::bigint = public.store_products.id
    );

  insert into public.store_content (id, content)
  values (1, p_content)
  on conflict (id) do update set content = excluded.content;
end
$$;

revoke all on function public.publish_store(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.publish_store(jsonb, jsonb) to service_role;

insert into public.store_content (id, content)
values (
  1,
  '{
    "heroTitle": "Ideas made<br> <em>real.</em>",
    "heroIntro": "Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",
    "customTitle": "Dream it.<br><em>We''ll print it.</em>",
    "customIntro": "Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we''ll see what we can make.",
    "storeName": "Woo Prints",
    "storeEmail": "hello@woo-prints.example",
    "faq": [
      {"question": "What are your products made from?", "answer": "Products can be printed in materials such as PLA or PETG. The material used will be listed on each product once you configure your catalogue."},
      {"question": "Can I request a different colour?", "answer": "Often, yes. Colour options depend on the design and available filament. Send a custom enquiry before ordering."},
      {"question": "Can you print my own design?", "answer": "Yes, custom projects can be discussed. Send a description and, if available, an STL or 3MF file."},
      {"question": "How long will my order take?", "answer": "Production time varies by item. Contact us before ordering if you need a delivery estimate."}
    ]
  }'::jsonb
)
on conflict (id) do nothing;
