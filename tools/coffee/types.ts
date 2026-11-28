export const METHODS = ["espresso", "pour_over"] as const;
export const TASTES = ["sour", "bitter", "thin", "harsh", "balanced"] as const;

export type Method = (typeof METHODS)[number];
export type Taste = (typeof TASTES)[number];

export const METHOD_LABELS: Record<Method, string> = { espresso: "Espresso", pour_over: "Pour over" };

export const DEFAULT_MACHINE = "Breville Barista Express";

export const TIME_ZONE = "America/Los_Angeles";

export function localDate(at: Date): string {
	return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export type BeanRef = { id: string; name: string; roaster: string | null; roastDate: string | null };

export type Bean = BeanRef & { notes: string; brews: number; lastBrewedOn: string | null; createdAt: string; updatedAt: string };

export type Brew = {
	id: string;
	clientKey: string;
	brewedOn: string;
	brewedAt: string | null;
	method: Method;
	bean: BeanRef | null;
	doseG: number | null;
	yieldG: number | null;
	waterG: number | null;
	ratio: number | null;
	totalTimeS: number | null;
	taste: Taste[];
	tasteNotes: string;
	rating: number | null;
	notes: string;
	photoUrl: string | null;
	grindSetting: number | null;
	tempC: number | null;
	machine: string | null;
	grindAmountDeg: number | null;
	innerBurr: number | null;
	basket: string | null;
	brewer: string | null;
	grinder: string | null;
	bloomG: number | null;
	bloomS: number | null;
	pourSchedule: string;
	createdBy: string;
	createdAt: string;
	updatedAt: string;
};

export type LastSettings = { last: Brew | null; best: Brew | null };

export type BeanSettings = Bean & { last: Partial<Record<Method, Brew>> };

export type Overview = { brews: Brew[]; beans: BeanSettings[] };
