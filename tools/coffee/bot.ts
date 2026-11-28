import { z } from "zod";
import { defineMcpTool, McpToolError, toolMcp } from "../../worker/mcp.ts";
import * as input from "./schemas.ts";
import { deleteBrew, getLastSettings, listBeans, listBrews, logBrew, Rejected, refusal, updateBrew, upsertBean } from "./store.ts";

async function asTool<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof Rejected) throw new McpToolError(error.message);
		const reason = refusal(error);
		if (reason !== null) throw new McpToolError(reason);
		throw error;
	}
}

export const coffeeMcp = toolMcp({
	name: "coffee",
	tools: [
		defineMcpTool({
			name: "log_brew",
			description:
				"Log one espresso or pour over brew. Fields not used by the method are rejected. ratio is computed from yield or water over dose. A retry with the same client_key returns the stored brew with created false when every field it sends matches; a sent field that differs is rejected, and so is the key of a deleted brew.",
			input: input.logBrew,
			idempotent: true,
			run: (args, { db, bot }) => asTool(() => db((client) => logBrew(client, args, bot))),
		}),
		defineMcpTool({
			name: "update_brew",
			description: "Change fields on a brew by id. Fields you omit keep their values, and null clears one; null machine on espresso puts back Breville Barista Express. method and client_key never change. Returns the brew.",
			input: input.updateBrew,
			idempotent: true,
			run: (args, { db }) => asTool(() => db((client) => updateBrew(client, args))),
		}),
		defineMcpTool({
			name: "delete_brew",
			description: "Delete a brew, only when Matt asks. Its client_key can't be used again, so a retried log_brew never brings it back. An id that is already gone is an error and writes nothing.",
			input: input.brewId,
			run: ({ id }, { db, bot }) => asTool(() => db((client) => deleteBrew(client, id, bot))),
		}),
		defineMcpTool({
			name: "list_brews",
			description: "Brews newest first. Filter by method, by bean_id or unknown_bean (not both), and by brewed_on from since to until.",
			input: input.listBrews,
			readOnly: true,
			run: (args, { db }) => asTool(() => db((client) => listBrews(client, args))),
		}),
		defineMcpTool({
			name: "get_last_settings",
			description: "For dialing in: the newest brew of one method and the highest rated one (newest wins a tie). bean_id narrows to one bean, unknown_bean to brews with no bean, neither means every bean; not both. Either result is null when there is none.",
			input: input.lastSettings,
			readOnly: true,
			run: (args, { db }) => asTool(() => db((client) => getLastSettings(client, args))),
		}),
		defineMcpTool({
			name: "upsert_bean",
			description:
				"Create a bean, or update one by id or by name, roaster and roast date (any case). A new bag with a new roast date is a new bean. Fields you omit keep their values. Returns the bean and whether it was created.",
			input: input.upsertBean,
			idempotent: true,
			run: (args, { db }) => asTool(() => db((client) => upsertBean(client, args))),
		}),
		defineMcpTool({
			name: "list_beans",
			description: "Every bean, newest roast first, with its brew count and last brewed date.",
			input: z.strictObject({}),
			readOnly: true,
			run: (_, { db }) => asTool(() => db(listBeans)),
		}),
	],
});
