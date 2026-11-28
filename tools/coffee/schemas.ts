import { z } from "zod";
import { METHOD_LABELS, type Method, METHODS, TASTES } from "./types.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value: string): boolean {
	const time = Date.parse(`${value}T00:00:00Z`);
	return DATE.test(value) && Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

export const isoDate = z.string().refine(isIsoDate, "Use a date like 2026-11-28");
const uuid = z.uuid();
const name = z.string().trim().min(1).max(200);
const label = z.string().trim().min(1).max(200).nullable().optional();
const longText = z.string().trim().max(4000).nullable().optional();
const grams = (max: number) => z.number().positive().max(max).nullable().optional();
const seconds = (max: number) => z.number().int().min(1).max(max).nullable().optional();

export const method = z.enum(METHODS);

export const brewFields = {
	bean_id: uuid.nullable().optional().describe("A bean from list_beans or upsert_bean. Null or absent means the beans are unknown"),
	dose_g: grams(100).describe("Coffee in, grams"),
	yield_g: grams(200).describe("Espresso only. Liquid out, grams"),
	water_g: grams(2000).describe("Pour over only. Total water, grams"),
	total_time_s: seconds(3600).describe("Shot time or total brew time, seconds"),
	taste: z.array(z.enum(TASTES)).max(TASTES.length).optional().describe("Replaces the stored tags"),
	taste_notes: longText,
	rating: z.number().int().min(1).max(5).nullable().optional(),
	notes: longText,
	photo_url: z.url({ protocol: /^https$/ }).max(2000).nullable().optional().describe("An https link to a photo Matt shared. Usually null. Never invent one"),
	grind_setting: z.number().min(0).max(1000).nullable().optional().describe("The grinder's dial number or setting"),
	temp_c: z.number().min(50).max(100).nullable().optional().describe("Brew temperature for espresso, water temperature for pour over, in Celsius"),
	machine: label.describe("Espresso only. Breville Barista Express when omitted on a new brew or set to null"),
	grind_amount_deg: z.number().min(0).max(360).nullable().optional().describe("Espresso only. Grind amount dial position, degrees"),
	inner_burr: z.number().int().min(1).max(20).nullable().optional().describe("Espresso only. Inner burr setting"),
	basket: label.describe("Espresso only"),
	brewer: label.describe("Pour over only, like V60"),
	grinder: label.describe("Pour over only"),
	bloom_g: grams(500).describe("Pour over only"),
	bloom_s: seconds(600).describe("Pour over only"),
	pour_schedule: longText.describe("Pour over only"),
};

export type BrewFields = { [K in keyof typeof brewFields]?: z.infer<(typeof brewFields)[K]> };

export const ESPRESSO_ONLY = ["yield_g", "machine", "grind_amount_deg", "inner_burr", "basket"] as const satisfies readonly (keyof BrewFields)[];
export const POUR_OVER_ONLY = ["water_g", "brewer", "grinder", "bloom_g", "bloom_s", "pour_schedule"] as const satisfies readonly (keyof BrewFields)[];

export function wrongMethodFields(brewMethod: Method, fields: BrewFields): string | null {
	const foreign = brewMethod === "espresso" ? POUR_OVER_ONLY : ESPRESSO_ONLY;
	const sent = foreign.filter((key) => fields[key] !== undefined && fields[key] !== null);
	if (sent.length === 0) return null;
	return `${sent.join(", ")} ${sent.length === 1 ? "is" : "are"} not used on ${METHOD_LABELS[brewMethod].toLowerCase()} brews`;
}

const brewedAt = z
	.union([isoDate, z.iso.datetime({ offset: true })])
	.describe(
		"Either a date, 2026-11-28, when the time is unknown: brewed_on is that date and brewed_at stays null. Or a time with its offset, 2026-11-28T09:40:00-08:00: brewed_on is its date in America/Los_Angeles. Omitted means now. No more than 5 minutes in the future",
	);

export const logBrew = z
	.strictObject({
		client_key: z.string().min(1).max(100).describe("Your key for this brew. A retry with the same key and content returns the first brew and writes nothing"),
		method,
		brewed_at: brewedAt.optional(),
		...brewFields,
	})
	.superRefine((brew, context) => {
		const wrong = wrongMethodFields(brew.method, brew);
		if (wrong !== null) context.addIssue({ code: "custom", message: wrong });
	});

export const updateBrew = z.strictObject({
	id: uuid,
	brewed_at: brewedAt.optional(),
	...brewFields,
});

export const brewId = z.strictObject({ id: uuid });

const beanFilter = {
	bean_id: uuid.optional().describe("Only brews with this bean"),
	unknown_bean: z.literal(true).optional().describe("Only brews with no bean. Leave out both bean_id and unknown_bean for every bean"),
};

const ONE_BEAN_FILTER = "Send bean_id or unknown_bean, not both";
const oneBeanFilter = (filter: { bean_id?: string | undefined; unknown_bean?: true | undefined }) => filter.bean_id === undefined || filter.unknown_bean === undefined;

export const listBrews = z
	.strictObject({
		method: method.optional(),
		...beanFilter,
		since: isoDate.optional().describe("First brewed_on date to include"),
		until: isoDate.optional().describe("Last brewed_on date to include"),
		limit: z.number().int().min(1).max(100).optional().describe("Default 20"),
	})
	.refine(oneBeanFilter, ONE_BEAN_FILTER)
	.refine((filter) => filter.since === undefined || filter.until === undefined || filter.since <= filter.until, "since must be on or before until");

export const lastSettings = z.strictObject({ method, ...beanFilter }).refine(oneBeanFilter, ONE_BEAN_FILTER);

export const upsertBean = z
	.strictObject({
		id: uuid.optional().describe("Updates this bean. Fields you omit keep their values"),
		name: name.optional(),
		roaster: label,
		roast_date: isoDate.nullable().optional(),
		notes: longText,
	})
	.refine((bean) => bean.id !== undefined || bean.name !== undefined, "Send id, or name for a new bean");

export type LogBrew = z.infer<typeof logBrew>;
export type UpdateBrew = z.infer<typeof updateBrew>;
export type ListBrews = z.infer<typeof listBrews>;
export type LastSettingsInput = z.infer<typeof lastSettings>;
export type UpsertBean = z.infer<typeof upsertBean>;
