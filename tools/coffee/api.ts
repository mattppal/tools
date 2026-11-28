import { defineToolApi } from "../../worker/tool-api.ts";
import { coffeeMcp } from "./bot.ts";
import { getOverview } from "./store.ts";

export default defineToolApi(async (request, context) => {
	const { path, db, caller } = context;
	if (path === "/mcp") return coffeeMcp(request, context);
	if (caller.kind === "bot") return Response.json({ error: "Forbidden: the coffee page routes are for Matt" }, { status: 403 });
	if (request.method === "GET" && path === "/overview") return Response.json(await db(getOverview), { headers: { "cache-control": "no-store" } });
	return Response.json({ error: "Not found" }, { status: 404 });
});
