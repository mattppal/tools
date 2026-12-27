import { expect, test } from "bun:test";
import type { SleepStage } from "./apple-health.ts";
import type { HealthDay } from "./health.ts";
import { buildNights, type Segment, type WithingsNight, withNights } from "./nights.ts";

const PST = -480;
const at = (iso: string) => Date.parse(iso);
const segment = (source: string, stage: SleepStage, start: string, end: string): Segment => ({ source, stage, start: at(start), end: at(end), offsetMin: PST });

const withingsNight = (start: string, end: string): WithingsNight => ({
	start: at(start),
	end: at(end),
	timezone: "America/Los_Angeles",
	asleepS: 25_200,
	inBedS: 27_000,
	lightS: 15_000,
	deepS: 5000,
	remS: 5200,
	awakeS: 1200,
	hrMin: 54,
	rrAvg: 15,
});

test("a night away from the Eight Sleep falls back to Withings, in the night's own time zone", () => {
	const [night] = buildNights([], [], [withingsNight("2026-11-22T07:10:00Z", "2026-11-22T14:40:00Z")]);
	expect(night).toMatchObject({ date: "2026-11-22", source: "Withings", bedtime: "23:10", wake: "06:40", asleepS: 25_200, restingHr: 54, respiratoryRate: 15, timeline: [], alsoFrom: [] });
});

test("Eight Sleep beats the watch, and both beat Withings, on the same night", () => {
	const nights = buildNights(
		[segment("Matt’s Apple Watch", "core", "2026-11-21T07:00:00Z", "2026-11-21T15:00:00Z"), segment("Eight Sleep", "core", "2026-11-21T07:30:00Z", "2026-11-21T14:00:00Z")],
		[],
		[withingsNight("2026-11-21T07:00:00Z", "2026-11-21T14:30:00Z")],
	);
	expect(nights.map(({ date, source, alsoFrom }) => ({ date, source, alsoFrom }))).toEqual([{ date: "2026-11-21", source: "Eight Sleep", alsoFrom: ["Matt’s Apple Watch", "Withings"] }]);
});

const WATCH = "Matt’s Apple Watch";
const picked = (segments: Segment[]) => buildNights(segments, [], []).map(({ date, source, asleepS, alsoFrom }) => ({ date, source, asleepS, alsoFrom }));

test("Google Health beats Eight Sleep, the watch and Withings on the same night, even when it slept less", () => {
	const nights = buildNights(
		[
			segment("Google Health", "core", "2026-12-21T06:00:00Z", "2026-12-21T12:00:00Z"),
			segment("Eight Sleep", "core", "2026-12-21T05:30:00Z", "2026-12-21T13:30:00Z"),
			segment(WATCH, "core", "2026-12-21T05:00:00Z", "2026-12-21T14:00:00Z"),
		],
		[],
		[withingsNight("2026-12-21T05:00:00Z", "2026-12-21T14:00:00Z")],
	);
	expect(nights.map(({ date, source, asleepS, alsoFrom }) => ({ date, source, asleepS, alsoFrom }))).toEqual([
		{ date: "2026-12-21", source: "Google Health", asleepS: 6 * 3600, alsoFrom: ["Eight Sleep", WATCH, "Withings"] },
	]);
});

test("Google Health wins on a night the watch would have taken from a partial Eight Sleep night", () => {
	expect(
		picked([
			segment(WATCH, "core", "2026-12-11T06:30:00Z", "2026-12-11T14:10:00Z"),
			segment("Eight Sleep", "core", "2026-12-11T08:18:00Z", "2026-12-11T14:11:00Z"),
			segment("Google Health", "core", "2026-12-11T06:31:00Z", "2026-12-11T14:10:00Z"),
		]),
	).toEqual([{ date: "2026-12-11", source: "Google Health", asleepS: 27_540, alsoFrom: ["Eight Sleep", WATCH] }]);
});

test("when two Google Health sleeps share a wake date, the one with the most time asleep wins", () => {
	expect(
		picked([
			segment("Google Health", "core", "2026-12-14T21:00:00Z", "2026-12-14T21:40:00Z"),
			segment("Google Health", "core", "2026-12-14T05:20:00Z", "2026-12-14T13:30:00Z"),
			segment("Eight Sleep", "core", "2026-12-14T05:00:00Z", "2026-12-14T14:00:00Z"),
		]),
	).toEqual([{ date: "2026-12-14", source: "Google Health", asleepS: 29_400, alsoFrom: ["Eight Sleep"] }]);
});

test("a partial Eight Sleep night that starts hours after the watch fell asleep gives way to the longer watch night", () => {
	expect(
		picked([
			segment(WATCH, "core", "2026-11-25T07:06:00Z", "2026-11-25T14:40:00Z"),
			segment("Eight Sleep", "in_bed", "2026-11-25T09:12:00Z", "2026-11-25T15:10:00Z"),
			segment("Eight Sleep", "core", "2026-11-25T09:12:30Z", "2026-11-25T14:48:00Z"),
		]),
	).toEqual([{ date: "2026-11-25", source: WATCH, asleepS: 27_240, alsoFrom: ["Eight Sleep"] }]);
});

test("a partial Eight Sleep night that ends hours before the watch woke also gives way", () => {
	expect(picked([segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T15:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T07:10:00Z", "2026-11-25T12:00:00Z")])[0]?.source).toBe(WATCH);
});

test("an Eight Sleep night whose scored sleep covered the whole night stays, however little of it was asleep", () => {
	expect(
		picked([
			segment(WATCH, "core", "2026-11-23T05:30:00Z", "2026-11-23T13:00:00Z"),
			segment("Eight Sleep", "in_bed", "2026-11-23T05:24:00Z", "2026-11-23T13:11:30Z"),
			segment("Eight Sleep", "core", "2026-11-23T05:24:00Z", "2026-11-23T05:50:00Z"),
			segment("Eight Sleep", "awake", "2026-11-23T05:50:00Z", "2026-11-23T12:10:00Z"),
			segment("Eight Sleep", "core", "2026-11-23T12:10:00Z", "2026-11-23T13:11:30Z"),
		])[0],
	).toMatchObject({ source: "Eight Sleep", alsoFrom: [WATCH] });
});

test("in-bed time before Eight Sleep's first scored sleep counts as missed, so the Nov 26 watch night wins", () => {
	const watch = "Matt’s Apple\u00a0Watch";
	expect(
		picked([
			segment(watch, "core", "2026-11-26T05:00:16Z", "2026-11-26T11:54:44Z"),
			segment(watch, "awake", "2026-11-26T11:54:44Z", "2026-11-26T13:23:20Z"),
			segment(watch, "core", "2026-11-26T13:23:20Z", "2026-11-26T14:49:57Z"),
			segment("Eight Sleep", "in_bed", "2026-11-26T04:51:00Z", "2026-11-26T15:01:30Z"),
			segment("Eight Sleep", "core", "2026-11-26T07:37:00Z", "2026-11-26T12:02:30Z"),
			segment("Eight Sleep", "awake", "2026-11-26T12:02:30Z", "2026-11-26T12:48:30Z"),
			segment("Eight Sleep", "core", "2026-11-26T12:48:30Z", "2026-11-26T14:59:00Z"),
		]),
	).toEqual([{ date: "2026-11-26", source: watch, asleepS: 30_065, alsoFrom: ["Eight Sleep"] }]);
});

test("Eight Sleep awake until near the end gives way to a watch that slept the whole night", () => {
	expect(
		picked([
			segment(WATCH, "core", "2026-11-23T05:30:00Z", "2026-11-23T13:00:00Z"),
			segment("Eight Sleep", "in_bed", "2026-11-23T05:24:00Z", "2026-11-23T13:11:30Z"),
			segment("Eight Sleep", "awake", "2026-11-23T05:24:00Z", "2026-11-23T12:10:00Z"),
			segment("Eight Sleep", "core", "2026-11-23T12:10:00Z", "2026-11-23T13:11:30Z"),
		])[0],
	).toMatchObject({ source: WATCH, alsoFrom: ["Eight Sleep"] });
});

test("the boundaries are inclusive: exactly 90 minutes missed and exactly 60 minutes longer gives way to the watch", () => {
	expect(picked([segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T14:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T08:30:00Z", "2026-11-25T14:30:00Z")])[0]?.source).toBe(WATCH);
	expect(picked([segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T14:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T08:29:00Z", "2026-11-25T14:29:00Z")])[0]?.source).toBe("Eight Sleep");
	expect(picked([segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T14:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T08:30:00Z", "2026-11-25T14:31:00Z")])[0]?.source).toBe("Eight Sleep");
});

test("when two watch sleeps share a wake date, the one with the most time asleep is weighed against Eight Sleep", () => {
	const eight = segment("Eight Sleep", "core", "2026-11-25T09:00:00Z", "2026-11-25T13:00:00Z");
	const night = segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T14:30:00Z");
	const nap = segment(WATCH, "core", "2026-11-25T21:00:00Z", "2026-11-25T22:00:00Z");
	expect(picked([nap, eight, night])).toEqual([{ date: "2026-11-25", source: WATCH, asleepS: 7.5 * 3600, alsoFrom: ["Eight Sleep"] }]);
	expect(picked([nap, eight])[0]?.source).toBe("Eight Sleep");
});

test("two watch sleeps with the same time asleep are weighed by the earlier one", () => {
	const eight = segment("Eight Sleep", "core", "2026-11-25T09:00:00Z", "2026-11-25T11:00:00Z");
	const night = segment(WATCH, "core", "2026-11-25T06:00:00Z", "2026-11-25T09:00:00Z");
	const nap = segment(WATCH, "core", "2026-11-25T19:00:00Z", "2026-11-25T22:00:00Z");
	expect(buildNights([nap, eight, night], [], [])[0]).toMatchObject({ source: WATCH, bedtime: "22:00", wake: "01:00" });
});

test("Eight Sleep stays when it started late but the watch slept less than an hour more", () => {
	expect(picked([segment(WATCH, "core", "2026-11-25T07:00:00Z", "2026-11-25T13:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T09:00:00Z", "2026-11-25T14:30:00Z")])[0]?.source).toBe("Eight Sleep");
});

test("the watch replaces a partial Eight Sleep night under the name Apple Health gives it, with a no-break space", () => {
	const watch = "Matt’s Apple\u00a0Watch";
	expect(
		picked([
			segment(watch, "core", "2026-11-28T06:53:38Z", "2026-11-28T14:50:07Z"),
			segment("Eight Sleep", "in_bed", "2026-11-28T09:02:00Z", "2026-11-28T15:04:30Z"),
			segment("Eight Sleep", "core", "2026-11-28T09:02:00Z", "2026-11-28T13:50:00Z"),
		]),
	).toEqual([{ date: "2026-11-28", source: watch, asleepS: 28_589, alsoFrom: ["Eight Sleep"] }]);
});

test("without Google Health, only the watch can replace a partial Eight Sleep night, not another sleep app", () => {
	expect(picked([segment("AutoSleep", "asleep", "2026-11-25T06:00:00Z", "2026-11-25T15:00:00Z"), segment("Eight Sleep", "core", "2026-11-25T09:00:00Z", "2026-11-25T13:00:00Z")])[0]?.source).toBe("Eight Sleep");
});

test("a wake in the middle of the night stays one night, and an afternoon nap does not replace it", () => {
	const nights = buildNights(
		[
			segment("Matt’s Apple Watch", "core", "2026-11-21T07:00:00Z", "2026-11-21T10:00:00Z"),
			segment("Matt’s Apple Watch", "core", "2026-11-21T11:30:00Z", "2026-11-21T14:00:00Z"),
			segment("Matt’s Apple Watch", "core", "2026-11-21T22:00:00Z", "2026-11-21T22:40:00Z"),
		],
		[],
		[],
	);
	expect(nights).toHaveLength(1);
	expect(nights[0]).toMatchObject({ bedtime: "23:00", wake: "06:00", asleepS: 5.5 * 3600, inBedS: 7 * 3600 });
});

test("a source without stages reports only time asleep", () => {
	const [night] = buildNights([segment("Sleep app", "asleep", "2026-11-21T07:00:00Z", "2026-11-21T14:00:00Z")], [], []);
	expect(night).toMatchObject({ asleepS: 7 * 3600, lightS: null, deepS: null, remS: null, timeline: [{ stage: "asleep", startS: 0, endS: 7 * 3600 }] });
});

test("vitals prefer the night's own source and fall back to any other", () => {
	const nights = buildNights(
		[segment("Eight Sleep", "deep", "2026-11-21T07:00:00Z", "2026-11-21T14:00:00Z")],
		[
			{ metric: "heart_rate_variability", source: "Matt’s Apple Watch", at: at("2026-11-21T10:00:00Z"), offsetMin: PST, value: 40 },
			{ metric: "heart_rate_variability", source: "Eight Sleep", at: at("2026-11-21T14:00:00Z"), offsetMin: PST, value: 61 },
			{ metric: "heart_rate_variability", source: "Eight Sleep", at: at("2026-11-21T20:00:00Z"), offsetMin: PST, value: 99 },
			{ metric: "respiratory_rate", source: "Matt’s Apple Watch", at: at("2026-11-21T12:00:00Z"), offsetMin: PST, value: 13.26 },
			{ metric: "resting_heart_rate", source: "Matt’s Apple Watch", at: at("2026-11-21T07:30:00Z"), offsetMin: PST, value: 70 },
			{ metric: "resting_heart_rate", source: "Matt’s Apple Watch", at: at("2026-11-21T15:00:00Z"), offsetMin: PST, value: 51 },
		],
		[],
	);
	expect(nights[0]).toMatchObject({ hrv: 61, respiratoryRate: 13.3, restingHr: 51 });
});

test("a Withings night keeps its daily_health row, and an Apple night replaces the Withings sleep fields", () => {
	const day = (date: string, extra: Partial<HealthDay> = {}): HealthDay => ({
		date,
		steps: 8000,
		activeKcal: null,
		totalKcal: null,
		distanceM: null,
		dayHrAvg: null,
		dayHrMin: null,
		dayHrMax: null,
		restingHr: 47,
		sleeps: 2,
		sleepS: 25_200,
		sleepScore: 82,
		sleepHrAvg: 55,
		sleepRrAvg: 14,
		workouts: 0,
		workoutKcal: null,
		workoutS: null,
		...extra,
	});
	const nights = buildNights(
		[segment("Eight Sleep", "deep", "2026-11-21T07:00:00Z", "2026-11-21T14:00:00Z")],
		[{ metric: "respiratory_rate", source: "Eight Sleep", at: at("2026-11-21T10:00:00Z"), offsetMin: PST, value: 14.5 }],
		[withingsNight("2026-11-20T07:10:00Z", "2026-11-20T14:40:00Z")],
	);
	expect(withNights([day("2026-11-20"), day("2026-11-21")], nights)).toEqual([
		day("2026-11-20"),
		day("2026-11-21", { restingHr: 47, sleeps: 1, sleepS: 7 * 3600, sleepScore: null, sleepHrAvg: null, sleepRrAvg: 14.5 }),
	]);
});
