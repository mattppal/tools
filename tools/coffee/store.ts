import type { Database } from "../../worker/db.ts";
import { type BrewFields, type LastSettingsInput, type ListBrews, type LogBrew, type UpdateBrew, type UpsertBean, wrongMethodFields } from "./schemas.ts";
import { type Bean, type BeanRef, type BeanSettings, type Brew, DEFAULT_MACHINE, type LastSettings, localDate, type Method, type Overview, type Taste } from "./types.ts";

export class Rejected extends Error {}

type Row = Record<string, unknown>;

const COLUMNS = {
	bean_id: "bean_id",
	dose_g: "dose_g",
	yield_g: "yield_g",
	water_g: "water_g",
	total_time_s: "total_time_s",
	taste: "taste",
	taste_notes: "taste_notes",
	rating: "rating",
	notes: "notes",
	photo_url: "photo_url",
	grind_setting: "grind_setting",
	temp_c: "temp_c",
	machine: "machine",
	grind_amount_deg: "grind_amount_deg",
	inner_burr: "inner_burr",
	basket: "basket",
	brewer: "brewer",
	grinder: "grinder",
	bloom_g: "bloom_g",
	bloom_s: "bloom_s",
	pour_schedule: "pour_schedule",
} as const satisfies Record<keyof BrewFields, string>;

const FIELD_KEYS = Object.keys(COLUMNS) as (keyof BrewFields)[];

const NOT_NULL_TEXT = new Set<keyof BrewFields>(["taste_notes", "notes", "pour_schedule"]);

const ORDER = "w.brewed_on desc, w.brewed_at desc nulls last, w.created_at desc";

const BREW_SELECT = `select w.id, w.client_key, w.brewed_on::text as brewed_on, w.brewed_at, w.method, w.dose_g, w.yield_g, w.water_g, w.ratio, w.total_time_s, w.taste,
	w.taste_notes, w.rating, w.notes, w.photo_url, w.grind_setting, w.temp_c, w.machine, w.grind_amount_deg, w.inner_burr, w.basket, w.brewer, w.grinder,
	w.bloom_g, w.bloom_s, w.pour_schedule, w.created_by, w.created_at, w.updated_at,
	case when n.id is null then null else jsonb_build_object('id', n.id, 'name', n.name, 'roaster', n.roaster, 'roastDate', n.roast_date::text) end as bean
from coffee.brews w left join coffee.beans n on n.id = w.bean_id`;

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const clean = (text: string) => text.trim().replace(/\s+/g, " ");

function toBrew(row: Row): Brew {
	return {
		id: String(row["id"]),
		clientKey: String(row["client_key"]),
		brewedOn: String(row["brewed_on"]),
		brewedAt: row["brewed_at"] === null ? null : iso(row["brewed_at"]),
		method: row["method"] as Method,
		bean: (row["bean"] as BeanRef | null) ?? null,
		doseG: num(row["dose_g"]),
		yieldG: num(row["yield_g"]),
		waterG: num(row["water_g"]),
		ratio: num(row["ratio"]),
		totalTimeS: num(row["total_time_s"]),
		taste: (row["taste"] as Taste[] | null) ?? [],
		tasteNotes: String(row["taste_notes"]),
		rating: num(row["rating"]),
		notes: String(row["notes"]),
		photoUrl: str(row["photo_url"]),
		grindSetting: num(row["grind_setting"]),
		tempC: num(row["temp_c"]),
		machine: str(row["machine"]),
		grindAmountDeg: num(row["grind_amount_deg"]),
		innerBurr: num(row["inner_burr"]),
		basket: str(row["basket"]),
		brewer: str(row["brewer"]),
		grinder: str(row["grinder"]),
		bloomG: num(row["bloom_g"]),
		bloomS: num(row["bloom_s"]),
		pourSchedule: String(row["pour_schedule"]),
		createdBy: String(row["created_by"]),
		createdAt: iso(row["created_at"]),
		updatedAt: iso(row["updated_at"]),
	};
}

function toBean(row: Row): Bean {
	return {
		id: String(row["id"]),
		name: String(row["name"]),
		roaster: str(row["roaster"]),
		roastDate: str(row["roast_date"]),
		notes: String(row["notes"]),
		brews: Number(row["brews"] ?? 0),
		lastBrewedOn: str(row["last_brewed_on"]),
		createdAt: iso(row["created_at"]),
		updatedAt: iso(row["updated_at"]),
	};
}

const FUTURE_LEAD_MS = 5 * 60_000;

function when(brewedAt: string | undefined, now: Date): { brewed_on: string; brewed_at: string | null } {
	if (brewedAt === undefined) return { brewed_on: localDate(now), brewed_at: now.toISOString() };
	if (brewedAt.length === 10) {
		if (brewedAt > localDate(now)) throw new Rejected(`brewed_at ${brewedAt} is in the future. Send the day it was brewed, no later than today.`);
		return { brewed_on: brewedAt, brewed_at: null };
	}
	const at = new Date(brewedAt);
	if (at.getTime() > now.getTime() + FUTURE_LEAD_MS) throw new Rejected(`brewed_at ${brewedAt} is in the future. Send when it was brewed, no later than now.`);
	return { brewed_on: localDate(at), brewed_at: at.toISOString() };
}

function stored(key: keyof BrewFields, value: unknown, method: Method): unknown {
	if (key === "machine" && value === null && method === "espresso") return DEFAULT_MACHINE;
	if (value === null && NOT_NULL_TEXT.has(key)) return "";
	if (key === "taste") return [...new Set((value as Taste[] | null) ?? [])].toSorted();
	return value;
}

function sentColumns(fields: BrewFields, method: Method): Record<string, unknown> {
	const values: Record<string, unknown> = {};
	for (const key of FIELD_KEYS) if (fields[key] !== undefined) values[COLUMNS[key]] = stored(key, fields[key], method);
	return values;
}

function sameValue(column: string, sent: unknown, kept: unknown): boolean {
	if (sent === null || kept === null || sent === undefined || kept === undefined) return (sent ?? null) === (kept ?? null);
	if (Array.isArray(sent) || Array.isArray(kept)) return JSON.stringify([...(sent as unknown[])].toSorted()) === JSON.stringify([...(kept as unknown[])].toSorted());
	if (column === "brewed_at") return new Date(sent as string).getTime() === new Date(kept as string | Date).getTime();
	if (typeof sent === "number") return sent === Number(kept);
	return String(sent) === String(kept);
}

export function refusal(error: unknown): string | null {
	const code = (error as { code?: unknown } | null)?.code;
	if (typeof code !== "string" || !(code.startsWith("22") || code.startsWith("23"))) return null;
	return `The database refused the write: ${(error as Error).message}`;
}

async function brewById(client: Database, id: string): Promise<Brew | null> {
	const row = (await client.query(`${BREW_SELECT} where w.id = $1`, [id])).rows[0] as Row | undefined;
	return row === undefined ? null : toBrew(row);
}

async function requireBean(client: Database, beanId: string | null | undefined): Promise<void> {
	if (beanId === null || beanId === undefined) return;
	const found = await client.query("select 1 from coffee.beans where id = $1", [beanId]);
	if (found.rows.length === 0) throw new Rejected(`No bean ${beanId}. Create it with upsert_bean first`);
}

async function retried(client: Database, clientKey: string, sent: Record<string, unknown>): Promise<{ brew: Brew; created: false } | null> {
	const gone = (await client.query<{ deleted_at: Date }>("select deleted_at from coffee.deleted_brews where client_key = $1", [clientKey])).rows[0];
	if (gone !== undefined) throw new Rejected(`client_key ${clientKey} belongs to a brew deleted at ${iso(gone.deleted_at)}. Use a new client_key to log it again`);
	const row = (await client.query("select *, brewed_on::text as brewed_on from coffee.brews where client_key = $1", [clientKey])).rows[0] as Row | undefined;
	if (row === undefined) return null;
	const differs = Object.entries(sent).filter(([column, value]) => !sameValue(column, value, row[column]));
	if (differs.length > 0) throw new Rejected(`client_key ${clientKey} already used with different ${differs.map(([column]) => column).join(", ")}`);
	return { brew: (await brewById(client, String(row["id"]))) as Brew, created: false };
}

export async function logBrew(client: Database, input: LogBrew, createdBy: string, now = new Date()): Promise<{ brew: Brew; created: boolean }> {
	const { client_key: clientKey, method, brewed_at: brewedAt, ...fields } = input;
	const time = when(brewedAt, now);
	const sent: Record<string, unknown> = { method, ...(brewedAt === undefined ? {} : time), ...sentColumns(fields, method) };
	const existing = await retried(client, clientKey, sent);
	if (existing !== null) return existing;
	await requireBean(client, fields.bean_id);
	const values: Record<string, unknown> = { client_key: clientKey, created_by: createdBy, ...time, ...sent };
	if (method === "espresso" && values["machine"] === undefined) values["machine"] = DEFAULT_MACHINE;
	const columns = Object.keys(values);
	const inserted = await client.query<{ id: string }>(
		`insert into coffee.brews (${columns.join(", ")}) values (${columns.map((_, index) => `$${index + 1}`).join(", ")}) on conflict (client_key) do nothing returning id`,
		Object.values(values),
	);
	const id = inserted.rows[0]?.id;
	if (id === undefined) return (await retried(client, clientKey, sent)) as { brew: Brew; created: false };
	return { brew: (await brewById(client, id)) as Brew, created: true };
}

export async function updateBrew(client: Database, input: UpdateBrew, now = new Date()): Promise<{ brew: Brew }> {
	const { id, brewed_at: brewedAt, ...fields } = input;
	const current = await brewById(client, id);
	if (current === null) throw new Rejected(`No brew ${id}`);
	const wrong = wrongMethodFields(current.method, fields);
	if (wrong !== null) throw new Rejected(wrong);
	await requireBean(client, fields.bean_id);
	const values: Record<string, unknown> = { ...(brewedAt === undefined ? {} : when(brewedAt, now)), ...sentColumns(fields, current.method) };
	const columns = Object.keys(values);
	if (columns.length === 0) return { brew: current };
	await client.query(`update coffee.brews set ${columns.map((column, index) => `${column} = $${index + 2}`).join(", ")}, updated_at = now() where id = $1`, [id, ...Object.values(values)]);
	return { brew: (await brewById(client, id)) as Brew };
}

export async function deleteBrew(client: Database, id: string, deletedBy: string): Promise<{ deleted: string }> {
	const deleted = await client.query(
		`with gone as (delete from coffee.brews where id = $1 returning id, client_key)
		insert into coffee.deleted_brews (client_key, brew_id, deleted_by) select client_key, id, $2 from gone returning brew_id`,
		[id, deletedBy],
	);
	if (deleted.rows.length === 0) throw new Rejected(`Brew ${id} not found`);
	return { deleted: id };
}

type BeanFilter = { bean_id?: string | undefined; unknown_bean?: true | undefined };

function beanWhere({ bean_id: beanId, unknown_bean: unknown }: BeanFilter, values: unknown[]): string[] {
	if (unknown === true) return ["w.bean_id is null"];
	if (beanId !== undefined) return [`w.bean_id = $${values.push(beanId)}`];
	return [];
}

export async function listBrews(client: Database, filter: ListBrews): Promise<{ brews: Brew[] }> {
	const values: unknown[] = [];
	const where = beanWhere(filter, values);
	if (filter.method !== undefined) where.push(`w.method = $${values.push(filter.method)}`);
	if (filter.since !== undefined) where.push(`w.brewed_on >= $${values.push(filter.since)}`);
	if (filter.until !== undefined) where.push(`w.brewed_on <= $${values.push(filter.until)}`);
	const clause = where.length === 0 ? "" : ` where ${where.join(" and ")}`;
	const rows = (await client.query(`${BREW_SELECT}${clause} order by ${ORDER} limit $${values.push(filter.limit ?? 20)}`, values)).rows as Row[];
	return { brews: rows.map(toBrew) };
}

export async function getLastSettings(client: Database, filter: LastSettingsInput): Promise<LastSettings> {
	await requireBean(client, filter.bean_id);
	const values: unknown[] = [filter.method];
	const where = ["w.method = $1", ...beanWhere(filter, values)].join(" and ");
	const last = (await client.query(`${BREW_SELECT} where ${where} order by ${ORDER} limit 1`, values)).rows[0] as Row | undefined;
	const best = (await client.query(`${BREW_SELECT} where ${where} and w.rating is not null order by w.rating desc, ${ORDER} limit 1`, values)).rows[0] as Row | undefined;
	return { last: last === undefined ? null : toBrew(last), best: best === undefined ? null : toBrew(best) };
}

const BEAN_SELECT = `select n.id, n.name, n.roaster, n.roast_date::text as roast_date, n.notes, n.created_at, n.updated_at,
	(select count(*)::int from coffee.brews w where w.bean_id = n.id) as brews,
	(select max(w.brewed_on)::text from coffee.brews w where w.bean_id = n.id) as last_brewed_on
from coffee.beans n`;

async function beanById(client: Database, id: string): Promise<Bean | null> {
	const row = (await client.query(`${BEAN_SELECT} where n.id = $1`, [id])).rows[0] as Row | undefined;
	return row === undefined ? null : toBean(row);
}

const NATURAL_KEY = "lower(btrim(name)) = lower(btrim($1)) and lower(btrim(coalesce(roaster, ''))) = lower(btrim(coalesce($2, ''))) and coalesce(roast_date, '-infinity') = coalesce($3::date, '-infinity')";

export async function upsertBean(client: Database, input: UpsertBean): Promise<{ bean: Bean; created: boolean }> {
	const name = input.name === undefined ? undefined : clean(input.name);
	const roaster = input.roaster === undefined || input.roaster === null ? input.roaster : clean(input.roaster);
	const fields: Record<string, unknown> = {};
	if (name !== undefined) fields["name"] = name;
	if (roaster !== undefined) fields["roaster"] = roaster;
	if (input.roast_date !== undefined) fields["roast_date"] = input.roast_date;
	if (input.notes !== undefined) fields["notes"] = input.notes ?? "";

	let id = input.id;
	if (id === undefined) {
		const found = (await client.query<{ id: string }>(`select id from coffee.beans where ${NATURAL_KEY}`, [name, roaster ?? null, input.roast_date ?? null])).rows[0];
		if (found === undefined) {
			const columns = Object.keys(fields);
			const inserted = await client.query<{ id: string }>(`insert into coffee.beans (${columns.join(", ")}) values (${columns.map((_, index) => `$${index + 1}`).join(", ")}) returning id`, Object.values(fields));
			return { bean: (await beanById(client, inserted.rows[0]?.id as string)) as Bean, created: true };
		}
		id = found.id;
	} else {
		const current = await beanById(client, id);
		if (current === null) throw new Rejected(`No bean ${id}`);
		const key = [name ?? current.name, roaster === undefined ? current.roaster : roaster, input.roast_date === undefined ? current.roastDate : input.roast_date];
		const other = (await client.query<{ id: string }>(`select id from coffee.beans where ${NATURAL_KEY} and id <> $4`, [...key, id])).rows[0];
		if (other !== undefined) throw new Rejected(`Name, roaster and roast date collide with bean ${other.id}`);
	}
	const columns = Object.keys(fields);
	if (columns.length > 0) await client.query(`update coffee.beans set ${columns.map((column, index) => `${column} = $${index + 2}`).join(", ")}, updated_at = now() where id = $1`, [id, ...Object.values(fields)]);
	return { bean: (await beanById(client, id)) as Bean, created: false };
}

export async function listBeans(client: Database): Promise<{ beans: Bean[] }> {
	const rows = (await client.query(`${BEAN_SELECT} order by n.roast_date desc nulls last, n.created_at desc`)).rows as Row[];
	return { beans: rows.map(toBean) };
}

export async function getOverview(client: Database): Promise<Overview> {
	const brews = ((await client.query(`${BREW_SELECT} order by ${ORDER} limit 200`)).rows as Row[]).map(toBrew);
	const { beans } = await listBeans(client);
	const latest = (
		(
			await client.query(
				`${BREW_SELECT} where w.id in (select distinct on (w.bean_id, w.method) w.id from coffee.brews w where w.bean_id is not null order by w.bean_id, w.method, ${ORDER})`,
			)
		).rows as Row[]
	).map(toBrew);
	const withSettings: BeanSettings[] = beans.map((bean) => ({ ...bean, last: Object.fromEntries(latest.filter((brew) => brew.bean?.id === bean.id).map((brew) => [brew.method, brew])) }));
	return { brews, beans: withSettings };
}
