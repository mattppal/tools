---
name: tool-coffee
description: "The Coffee tool at /coffee. Espresso and pour over brews, beans, and the last settings for each bean, logged by espresso coach over MCP. Use when changing tools/coffee/, its MCP tools, or its tables."
---

# Coffee

A log of Matt's espresso and pour over brews and the beans they used. Espresso coach writes every brew over MCP and reads the last settings for a bean when dialing in. The page is view only. There is no webhook; espresso coach pulls.

## UI

`index.tsx` picks the page from `useToolPath()`. Both pages read `GET /api/tools/coffee/overview`.

| Path | Page |
| --- | --- |
| `/coffee` | Brews, newest first, grouped by day. Each row shows the bean (or Unknown beans), method, time, dose in and yield or water out, ratio, shot time, grind and rating. Selecting a row opens the Details panel with every field. |
| `/coffee/beans` | Beans, newest roast first: roaster, roast date and days off roast, brew count, and the last espresso and pour over settings. |

## API

| Route | Who | Does |
| --- | --- | --- |
| `GET /api/tools/coffee/overview` | Matt | `{ brews: Brew[], beans: BeanSettings[] }`: the newest 200 brews, and every bean with its latest brew per method under `last` |
| `POST /api/tools/coffee/mcp` | espresso coach | MCP, below |

A service token gets 403 on the page routes.

## Bot

`bot.ts` mounts the tools with `toolMcp` from `worker/mcp.ts`. Only the `espresso` bot can call them.

| Tool | Flow |
| --- | --- |
| `log_brew` | Log one brew. Returns `{ brew, created }`. Idempotent on `client_key`, below. |
| `update_brew` | Change fields by `id`. Omitted fields keep their values, null clears one, and null `machine` on espresso puts back Breville Barista Express. `method` and `client_key` are not arguments. Returns `{ brew }`. |
| `delete_brew` | Only when Matt asks. Deletes a brew by `id` and returns `{ deleted }`. An id that is already gone is an error, `Brew <id> not found`, and writes nothing. |
| `list_brews` | Newest first. `method`, one bean filter, `since` and `until` (brewed_on dates, inclusive), `limit` 1 to 100, default 20. Read-only. |
| `get_last_settings` | `method` and one bean filter. Returns `{ last, best }`: the newest brew, and the highest rated one with the newest winning a tie. Read-only. |
| `upsert_bean` | Create a bean, or update one. A match by `id` may change any field, rename included. A match by name, roaster and roast date (trimmed, any case, a missing roaster or roast date counts as equal) updates only the fields sent. A change that would take another bean's name, roaster and roast date is an error naming that bean. Returns `{ bean, created }`. |
| `list_beans` | Every bean with `brews` and `lastBrewedOn`. Read-only. |

Rules:

- `brewed_at` takes one of two forms. A date, `2026-11-28`, when the time is unknown: `brewedOn` is that date and `brewedAt` stays null. A time with its offset, `2026-11-28T09:40:00-08:00`: `brewedAt` is that instant and `brewedOn` its date in America/Los_Angeles. A time without an offset is refused. Omitted means now. A time more than 5 minutes ahead, or a date after today in Los Angeles, is refused.
- Bean filters, the same on `list_brews` and `get_last_settings`: `bean_id` for that bean, `unknown_bean: true` for brews with no bean, neither for every bean. Sending both is refused.
- `client_key` makes a retry safe. A retry compares only the fields it sends, after trimming and with taste as a set, against the stored brew, never the server's defaults such as now or the machine. When they match it returns the stored brew with `created: false`; a field that differs is refused with `client_key <k> already used with different <fields>`. The key of a deleted brew is refused, so a retry never brings it back.
- `created_by` is the calling bot, never an argument.
- Every refusal is `isError` with a reason: a schema miss is `MCP error -32602`, and a database constraint is `The database refused the write: <reason>`. Neither is a 500.
- `The database refused the write: <reason>` passes Postgres's own message through to the bot, as is. Only the MCP does this. The page reads through `GET /overview`, and an error there is the Worker's plain 500 `Internal error`, so the UI never shows a raw database message.
- After `update_brew` changes a brew, retrying its original `log_brew` with the same `client_key` is refused as `already used with different <fields>`. That is correct: the brew was logged and then changed. Treat that refusal as done, not as a reason to retry.
- Espresso only: `yield_g`, `machine`, `grind_amount_deg`, `inner_burr`, `basket`. Pour over only: `water_g`, `brewer`, `grinder`, `bloom_g`, `bloom_s`, `pour_schedule`. Sending one on the other method is rejected, for example `water_g is not used on espresso brews`.
- `machine` defaults to Breville Barista Express on a new espresso brew.
- `ratio` is computed: yield or water over dose, two decimals.
- `temp_c` is Celsius. `grind_setting` and `grind_amount_deg` take decimals.
- An approximate value is stored as the number, with the approximation said in `notes`.
- `taste` is any of sour, bitter, thin, harsh, balanced, and replaces the stored list. `rating` is 1 to 5 or null.
- `photo_url` is usually null. Set it only to an https link Matt shared; never invent one. Nothing is uploaded.
- A brew's bean can be unknown: send `bean_id` null or leave it out.
- `taste` stays empty unless Matt names a tag. Approximations like "about 24 g" go in `notes`.

Inputs are snake_case and strict: an argument name a tool doesn't list, at any depth, fails the call with `MCP error -32602` and `Unrecognized key`. Outputs are camelCase.

Espresso coach authenticates with its own Access service token alone, `espresso-coach-bot`, sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret` with an explicit `User-Agent`. There is no bearer. The `espresso` entry in `BOTS` scopes it to `coffee` `POST /mcp`. Its `clientId` is null until Matt approves the token, so until then no Access identity maps to it and the endpoint answers 403 to everyone but Matt. Once approved: create the token and a Service Auth policy of the same name (`skills/tools-deploy/SKILL.md`, "Bot credentials"), store the pair in the 1Password item `tools-espresso-coach-bot`, and set the client ID in `BOTS`.

### Requests

`POST /api/tools/coffee/mcp` with `Content-Type: application/json` and `Accept: application/json, text/event-stream`. A rejected call is HTTP 200 with `result.isError: true` and the reason in `content[0].text`. `coffee.test.ts` sends each body below, in order, replacing `<bean id>` with the id `upsert_bean` returned and `<brew id>` with the id of the last `log_brew`, so they stay true.

The first backfill, an espresso with unknown beans:

```json
{ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "log_brew", "arguments": { "client_key": "espresso-2026-11-28-0940", "method": "espresso", "brewed_at": "2026-11-28T09:40:00-08:00", "bean_id": null, "grind_setting": 3, "grind_amount_deg": 270, "dose_g": 24, "yield_g": 55.5, "total_time_s": 50, "taste": [], "taste_notes": "quite good", "rating": null, "notes": "~24g dose, ~270 deg: straight down, then backed off a little" } } }
```

Add a bean and log a pour over with it:

```json
{ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "upsert_bean", "arguments": { "name": "Ethiopia Guji", "roaster": "Sey", "roast_date": "2026-11-20" } } }
```

```json
{ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "log_brew", "arguments": { "client_key": "pour-over-2026-11-27-1400", "method": "pour_over", "brewed_at": "2026-11-27T14:00:00-08:00", "bean_id": "<bean id>", "dose_g": 15, "water_g": 250, "total_time_s": 195, "brewer": "V60", "grinder": "Comandante", "grind_setting": 24, "temp_c": 94, "bloom_g": 45, "bloom_s": 40, "pour_schedule": "45 g bloom, then 100 g pours at 0:40 and 1:20", "taste": ["sour"], "rating": 3 } } }
```

Rate it after tasting:

```json
{ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "update_brew", "arguments": { "id": "<brew id>", "rating": 4, "taste": ["balanced"], "taste_notes": "sweeter as it cooled" } } }
```

Read:

```json
{ "jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": { "name": "get_last_settings", "arguments": { "method": "espresso", "unknown_bean": true } } }
```

```json
{ "jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": { "name": "list_brews", "arguments": { "bean_id": "<bean id>", "since": "2026-11-01", "until": "2026-11-30", "limit": 10 } } }
```

```json
{ "jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": { "name": "list_beans", "arguments": {} } }
```

## Data

Schema `coffee`, from `migrations/0001-create-schema.sql`.

| Table | Holds |
| --- | --- |
| `beans` | `name`, `roaster`, `roast_date`, `notes`. Unique on trimmed, lowercased name and roaster plus roast date, with a missing roaster or roast date counting as equal, so two bags with the same name and no roaster collide and a new roast date is a new bean. |
| `brews` | `client_key` (unique), `brewed_on`, `brewed_at`, `method`, `bean_id` (null for unknown), `dose_g`, `yield_g`, `water_g`, `ratio` (generated), `total_time_s`, `taste`, `taste_notes`, `rating`, `notes`, `photo_url`, `grind_setting`, `temp_c`, the espresso fields (`machine`, `grind_amount_deg`, `inner_burr`, `basket`), the pour over fields (`brewer`, `grinder`, `bloom_g`, `bloom_s`, `pour_schedule`), and `created_by` (the bot's name). Check constraints keep each method's fields null on the other. |
| `deleted_brews` | One row per deleted brew: `client_key`, `brew_id`, `deleted_by`, `deleted_at`. Holds the key so it can't be reused. |
