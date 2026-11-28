import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Caller } from "../../worker/access.ts";
import type { Database, WithDb } from "../../worker/db.ts";
import api from "./api.ts";
import type { Bean, Brew, LastSettings, Overview } from "./types.ts";

const pg = new PGlite();
const dir = join(import.meta.dirname, "migrations");
const files = await Promise.all((await readdir(dir)).toSorted().map((name) => readFile(join(dir, name), "utf-8")));
await pg.exec(`create schema coffee; set search_path to coffee; ${files.join(";\n")}; set search_path to public;`);
const client = {
	query: async (text: string, values?: unknown[]) => {
		const result = await pg.query(text, values);
		return { ...result, rowCount: result.affectedRows ?? result.rows.length };
	},
} as unknown as Database;
const db: WithDb = (work) => work(client);

const ESPRESSO: Caller = { kind: "bot", bot: "espresso" };
const MATT: Caller = { kind: "owner", email: "mattppalmer@gmail.com" };
const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const skill = await readFile(join(import.meta.dirname, "SKILL.md"), "utf-8");

type CallResult = { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, unknown> };

async function send(path: string, init: { method?: string; body?: unknown; caller?: Caller } = {}): Promise<Response> {
	const { method = "POST", body, caller = ESPRESSO } = init;
	return await api(new Request(`https://tools.test/api/tools/coffee${path}`, { method, headers: HEADERS, body: body === undefined ? undefined : JSON.stringify(body) }), {
		env: {} as Env,
		ctx: { waitUntil() {} } as never,
		path,
		db,
		caller,
	});
}

async function call(name: string, args: Record<string, unknown>): Promise<CallResult> {
	const response = await send("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
	expect(response.status).toBe(200);
	return ((await response.json()) as { result: CallResult }).result;
}

async function ok<T>(name: string, args: Record<string, unknown>): Promise<T> {
	const result = await call(name, args);
	expect({ name, error: result.isError ? result.content[0]?.text : null }).toEqual({ name, error: null });
	return result.structuredContent as T;
}

async function rejected(name: string, args: Record<string, unknown>): Promise<string> {
	const result = await call(name, args);
	expect({ name, isError: result.isError }).toEqual({ name, isError: true });
	return result.content[0]?.text ?? "";
}

const brewCount = async () => Number((await pg.query<{ n: number }>("select count(*)::int as n from coffee.brews")).rows[0]?.n);

function documentedRequests(): { id: number; params: { name: string; arguments: Record<string, unknown> } }[] {
	return [...skill.matchAll(/```json\n([\s\S]*?)\n```/g)].map(([, json]) => JSON.parse(json ?? "")).filter((body) => body.method === "tools/call");
}

test("every documented request succeeds, in order, and the backfill is stored as sent", async () => {
	const requests = documentedRequests();
	expect(requests.length).toBeGreaterThanOrEqual(7);
	let beanId = "";
	let brewId = "";
	for (const request of requests) {
		const body = JSON.parse(JSON.stringify(request).replaceAll("<bean id>", beanId).replaceAll("<brew id>", brewId));
		const response = await send("/mcp", { body: { jsonrpc: "2.0", ...body } });
		const { result } = (await response.json()) as { result: CallResult };
		expect({ id: request.id, status: response.status, error: result.isError ? result.content[0]?.text : null }).toEqual({ id: request.id, status: 200, error: null });
		expect(result.structuredContent).toBeObject();
		if (request.params.name === "upsert_bean") beanId = (result.structuredContent as { bean: Bean }).bean.id;
		if (request.params.name === "log_brew") brewId = (result.structuredContent as { brew: Brew }).brew.id;
	}

	const { last } = await ok<LastSettings>("get_last_settings", { method: "espresso", unknown_bean: true });
	expect(last).toMatchObject({
		brewedOn: "2026-11-28",
		brewedAt: "2026-11-28T17:40:00.000Z",
		method: "espresso",
		bean: null,
		grindSetting: 3,
		grindAmountDeg: 270,
		doseG: 24,
		yieldG: 55.5,
		ratio: 2.31,
		totalTimeS: 50,
		taste: [],
		tasteNotes: "quite good",
		rating: null,
		notes: "~24g dose, ~270 deg: straight down, then backed off a little",
		machine: "Breville Barista Express",
		waterG: null,
		createdBy: "espresso",
	});

	const pourOver = await ok<LastSettings>("get_last_settings", { method: "pour_over", bean_id: beanId });
	expect(pourOver.last).toMatchObject({ rating: 4, taste: ["balanced"], tasteNotes: "sweeter as it cooled", ratio: 16.67, brewer: "V60", machine: null, bean: { name: "Ethiopia Guji", roaster: "Sey", roastDate: "2026-11-20" } });
	expect(pourOver.best?.id).toBe(pourOver.last?.id);
});

test("a retry compares only the fields it sends, and never the server's defaults", async () => {
	const brew = { client_key: "retry-1", method: "espresso", brewed_at: "2026-11-27", dose_g: 18, yield_g: 36, total_time_s: 28, taste: ["sour", "thin"], notes: " fast " };
	const first = await ok<{ brew: Brew; created: boolean }>("log_brew", brew);
	const before = await brewCount();
	const again = await ok<{ brew: Brew; created: boolean }>("log_brew", { ...brew, taste: ["thin", "sour"], notes: "fast" });
	const { brewed_at: _, ...withoutTime } = brew;
	const bare = await ok<{ brew: Brew; created: boolean }>("log_brew", withoutTime);
	const keyOnly = await ok<{ brew: Brew; created: boolean }>("log_brew", { client_key: "retry-1", method: "espresso" });
	expect([first.created, again.created, bare.created, keyOnly.created, await brewCount()]).toEqual([true, false, false, false, before]);
	expect(new Set([again.brew.id, bare.brew.id, keyOnly.brew.id])).toEqual(new Set([first.brew.id]));
	expect(first.brew).toMatchObject({ brewedOn: "2026-11-27", brewedAt: null, ratio: 2, notes: "fast", machine: "Breville Barista Express" });
	expect(await rejected("log_brew", { ...brew, yield_g: 40 })).toBe("client_key retry-1 already used with different yield_g");
	expect(await rejected("log_brew", { ...brew, brewed_at: "2026-11-26" })).toBe("client_key retry-1 already used with different brewed_on");
	expect(await rejected("log_brew", { client_key: "retry-1", method: "pour_over" })).toBe("client_key retry-1 already used with different method");

	const timed = { client_key: "retry-2", method: "espresso", dose_g: 18 };
	const now = await ok<{ brew: Brew; created: boolean }>("log_brew", timed);
	const later = await ok<{ brew: Brew; created: boolean }>("log_brew", timed);
	expect([now.created, later.created, later.brew.brewedAt === now.brew.brewedAt, now.brew.brewedAt !== null]).toEqual([true, false, true, true]);
});

test("brewed_at: a date leaves the time null, a time needs an offset and dates in Los Angeles, and the future is refused", async () => {
	const late = await ok<{ brew: Brew }>("log_brew", { client_key: "when-1", method: "espresso", brewed_at: "2026-11-27T23:30:00-08:00" });
	expect([late.brew.brewedOn, late.brew.brewedAt]).toEqual(["2026-11-27", "2026-11-28T07:30:00.000Z"]);
	const utc = await ok<{ brew: Brew }>("log_brew", { client_key: "when-2", method: "espresso", brewed_at: "2026-11-27T03:00:00Z" });
	expect(utc.brew.brewedOn).toBe("2026-11-26");
	expect(await rejected("log_brew", { client_key: "when-3", method: "espresso", brewed_at: "2026-11-27T09:40:00" })).toContain("MCP error -32602");
	const soon = new Date(Date.now() + 2 * 60_000).toISOString();
	expect((await ok<{ brew: Brew }>("log_brew", { client_key: "when-4", method: "espresso", brewed_at: soon })).brew.brewedAt).toBe(soon);
	const future = new Date(Date.now() + 10 * 60_000).toISOString();
	expect(await rejected("log_brew", { client_key: "when-5", method: "espresso", brewed_at: future })).toBe(`brewed_at ${future} is in the future. Send when it was brewed, no later than now.`);
	expect(await rejected("log_brew", { client_key: "when-6", method: "espresso", brewed_at: "2099-01-01" })).toContain("is in the future");
	for (const key of ["when-1", "when-2", "when-4"]) {
		const id = (await pg.query<{ id: string }>("select id from coffee.brews where client_key = $1", [key])).rows[0]?.id;
		await ok("delete_brew", { id });
	}
});

test("every refusal is an MCP error with a reason, never a 500", async () => {
	const { brew } = await ok<{ brew: Brew }>("log_brew", { client_key: "refuse-1", method: "pour_over", water_g: 250, dose_g: 15 });
	const cases: [string, Record<string, unknown>, string][] = [
		["log_brew", { client_key: "refuse-2", method: "espresso", water_g: 250 }, "water_g is not used on espresso brews"],
		["log_brew", { client_key: "refuse-3", method: "pour_over", yield_g: 36, basket: "double" }, "yield_g, basket are not used on pour over brews"],
		["update_brew", { id: brew.id, yield_g: 36 }, "yield_g is not used on pour over brews"],
		["update_brew", { id: brew.id, grind_amount_deg: 90 }, "grind_amount_deg is not used on pour over brews"],
		["update_brew", { id: brew.id, method: "espresso" }, "Unrecognized key"],
		["log_brew", { client_key: "refuse-4", method: "espresso", taste: ["sweet"] }, "MCP error -32602"],
		["log_brew", { client_key: "refuse-5", method: "espresso", rating: 6 }, "MCP error -32602"],
		["log_brew", { client_key: "refuse-6", method: "espresso", rating: 0 }, "MCP error -32602"],
		["log_brew", { client_key: "refuse-7", method: "espresso", created_by: "matt" }, "Unrecognized key"],
		["log_brew", { client_key: "refuse-8", method: "espresso", photo_url: "http://example.com/a.jpg" }, "MCP error -32602"],
		["list_brews", { bean_id: brew.id, unknown_bean: true }, "Send bean_id or unknown_bean, not both"],
		["get_last_settings", { method: "espresso", bean_id: brew.id, unknown_bean: true }, "Send bean_id or unknown_bean, not both"],
		["list_brews", { since: "2026-11-28", until: "2026-11-01" }, "since must be on or before until"],
	];
	for (const [name, args, reason] of cases) expect({ name, args, reason: await rejected(name, args) }).toEqual({ name, args, reason: expect.stringContaining(reason) });
	await pg.exec("alter table coffee.brews add constraint test_short_notes check (length(notes) < 5) not valid");
	expect(await rejected("update_brew", { id: brew.id, notes: "much too long" })).toStartWith("The database refused the write:");
	await pg.exec("alter table coffee.brews drop constraint test_short_notes");
	await ok("delete_brew", { id: brew.id });
});

test("update clears with null and puts the machine back, and delete is final", async () => {
	const { brew } = await ok<{ brew: Brew }>("log_brew", { client_key: "edit-1", method: "espresso", rating: 2, notes: "too fast", grind_setting: 4.5, grind_amount_deg: 262.5, machine: "Gaggia" });
	const cleared = await ok<{ brew: Brew }>("update_brew", { id: brew.id, rating: null, notes: null, grind_setting: 4, machine: null });
	expect(cleared.brew).toMatchObject({ rating: null, notes: "", grindSetting: 4, grindAmountDeg: 262.5, machine: "Breville Barista Express", createdBy: "espresso" });
	const before = await brewCount();
	expect(await ok<{ deleted: string }>("delete_brew", { id: brew.id })).toEqual({ deleted: brew.id });
	expect(await rejected("delete_brew", { id: brew.id })).toBe(`Brew ${brew.id} not found`);
	expect(await rejected("log_brew", { client_key: "edit-1", method: "espresso", rating: 2 })).toStartWith("client_key edit-1 belongs to a brew deleted at");
	expect(await brewCount()).toBe(before - 1);
	const missing = "00000000-0000-4000-8000-000000000000";
	expect(await rejected("log_brew", { client_key: "edit-2", method: "espresso", bean_id: missing })).toBe(`No bean ${missing}. Create it with upsert_bean first`);
	expect(await rejected("get_last_settings", { method: "espresso", bean_id: missing })).toBe(`No bean ${missing}. Create it with upsert_bean first`);
});

test("upsert_bean: nulls collide, a key match updates only what was sent, and an id match may rename", async () => {
	const first = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { name: "Colombia  Huila", roaster: " Onyx ", roast_date: "2026-11-01", notes: "Washed" });
	const same = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { name: "colombia huila", roaster: "ONYX", roast_date: "2026-11-01" });
	expect([first.created, same.created, same.bean.id === first.bean.id, same.bean.notes, first.bean.name, first.bean.roaster]).toEqual([true, false, true, "Washed", "Colombia Huila", "Onyx"]);
	const fresh = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { name: "Colombia Huila", roaster: "Onyx", roast_date: "2026-11-15" });
	expect(fresh.created).toBe(true);
	expect(await rejected("upsert_bean", { id: fresh.bean.id, roast_date: "2026-11-01" })).toBe(`Name, roaster and roast date collide with bean ${first.bean.id}`);
	const renamed = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { id: fresh.bean.id, name: "Colombia Huila Decaf" });
	expect([renamed.created, renamed.bean.name, renamed.bean.roastDate]).toEqual([false, "Colombia Huila Decaf", "2026-11-15"]);

	const bag = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { name: "House Blend" });
	const again = await ok<{ bean: Bean; created: boolean }>("upsert_bean", { name: "house blend " });
	expect([bag.created, again.created, again.bean.id === bag.bean.id]).toEqual([true, false, true]);
	expect(pg.query("insert into coffee.beans (name) values ('House Blend')")).rejects.toThrow("beans_natural_key");
});

test("list_brews filters by bean and dates, the same bean filters as get_last_settings", async () => {
	const bean = (await ok<{ bean: Bean }>("upsert_bean", { name: "Filter Test" })).bean;
	await ok("log_brew", { client_key: "filter-1", method: "espresso", brewed_at: "2026-10-01", bean_id: bean.id, rating: 5 });
	await ok("log_brew", { client_key: "filter-2", method: "espresso", brewed_at: "2026-10-05", bean_id: bean.id, rating: 3 });
	await ok("log_brew", { client_key: "filter-3", method: "espresso", brewed_at: "2026-10-03" });
	const dates = async (args: Record<string, unknown>) => (await ok<{ brews: Brew[] }>("list_brews", args)).brews.map((brew) => brew.brewedOn);
	expect(await dates({ bean_id: bean.id })).toEqual(["2026-10-05", "2026-10-01"]);
	expect(await dates({ unknown_bean: true, since: "2026-10-01", until: "2026-10-31" })).toEqual(["2026-10-03"]);
	expect(await dates({ since: "2026-10-01", until: "2026-10-04" })).toEqual(["2026-10-03", "2026-10-01"]);
	const settings = await ok<LastSettings>("get_last_settings", { method: "espresso", bean_id: bean.id });
	expect([settings.last?.brewedOn, settings.best?.brewedOn]).toEqual(["2026-10-05", "2026-10-01"]);
	const anyBean = await ok<LastSettings>("get_last_settings", { method: "espresso" });
	expect((anyBean.last?.brewedOn ?? "") >= "2026-11-27").toBe(true);
});

test("a retry of the original log_brew after update_brew is refused as different", async () => {
	const original = { client_key: "changed-1", method: "espresso", brewed_at: "2026-11-20", dose_g: 18, rating: 3 };
	const { brew } = await ok<{ brew: Brew }>("log_brew", original);
	await ok("update_brew", { id: brew.id, rating: 4 });
	expect(await rejected("log_brew", original)).toBe("client_key changed-1 already used with different rating");
});

test("only the MCP turns a database refusal into a message; the page route throws to the Worker's plain 500", async () => {
	const failing: WithDb = () => Promise.reject(Object.assign(new Error('duplicate key value violates unique constraint "beans_natural_key"'), { code: "23505" }));
	const page = api(new Request("https://tools.test/api/tools/coffee/overview"), { env: {} as Env, ctx: { waitUntil() {} } as never, path: "/overview", db: failing, caller: MATT });
	expect(page).rejects.toThrow("beans_natural_key");
	const sources = await Promise.all(["api.ts", "ui.tsx", "brews.tsx", "beans.tsx", "index.tsx"].map((name) => readFile(join(import.meta.dirname, name), "utf-8")));
	expect(sources.filter((source) => source.includes("refusal"))).toEqual([]);
});

test("Matt reads the overview, a bot gets 403 there, and beans carry their last settings", async () => {
	expect((await send("/overview", { method: "GET" })).status).toBe(403);
	const response = await send("/overview", { method: "GET", caller: MATT });
	expect(response.status).toBe(200);
	const overview = (await response.json()) as Overview;
	expect(overview.brews.length).toBe(await brewCount());
	const guji = overview.beans.find((bean) => bean.name === "Ethiopia Guji");
	expect(guji?.last.pour_over?.brewer).toBe("V60");
	expect(guji?.last.espresso).toBeUndefined();
});
