create table beans (
	id uuid primary key default gen_random_uuid(),
	name text not null check (name = regexp_replace(btrim(name), '\s+', ' ', 'g') and length(name) between 1 and 200),
	roaster text check (roaster = regexp_replace(btrim(roaster), '\s+', ' ', 'g') and length(roaster) between 1 and 200),
	roast_date date,
	notes text not null default '',
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create unique index beans_natural_key on beans (lower(btrim(name)), lower(btrim(coalesce(roaster, ''))), coalesce(roast_date, '-infinity'));

create table brews (
	id uuid primary key default gen_random_uuid(),
	client_key text not null unique check (length(client_key) between 1 and 100),
	brewed_on date not null,
	brewed_at timestamptz,
	method text not null check (method in ('espresso', 'pour_over')),
	bean_id uuid references beans (id),
	dose_g numeric(5, 1) check (dose_g > 0),
	yield_g numeric(5, 1) check (yield_g > 0),
	water_g numeric(6, 1) check (water_g > 0),
	ratio numeric(5, 2) generated always as (round(coalesce(yield_g, water_g) / dose_g, 2)) stored,
	total_time_s integer check (total_time_s between 1 and 3600),
	taste text[] not null default '{}' check (taste <@ array['sour', 'bitter', 'thin', 'harsh', 'balanced']),
	taste_notes text not null default '',
	rating smallint check (rating between 1 and 5),
	notes text not null default '',
	photo_url text check (photo_url like 'https://%'),
	grind_setting numeric(5, 1) check (grind_setting >= 0),
	temp_c numeric(4, 1) check (temp_c between 50 and 100),
	machine text,
	grind_amount_deg numeric(4, 1) check (grind_amount_deg between 0 and 360),
	inner_burr smallint check (inner_burr between 1 and 20),
	basket text,
	brewer text,
	grinder text,
	bloom_g numeric(5, 1) check (bloom_g > 0),
	bloom_s integer check (bloom_s between 1 and 600),
	pour_schedule text not null default '',
	created_by text not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	check (method = 'espresso' or (yield_g is null and machine is null and grind_amount_deg is null and inner_burr is null and basket is null)),
	check (method = 'pour_over' or (water_g is null and brewer is null and grinder is null and bloom_g is null and bloom_s is null and pour_schedule = ''))
);

create index brews_latest on brews (brewed_on desc, brewed_at desc nulls last, created_at desc);

create index brews_bean_latest on brews (bean_id, method, brewed_on desc, brewed_at desc nulls last, created_at desc);

create table deleted_brews (
	client_key text primary key,
	brew_id uuid not null,
	deleted_by text not null,
	deleted_at timestamptz not null default now()
);
