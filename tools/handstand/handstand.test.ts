import { describe, expect, test } from "bun:test";
import raw from "./guides.json";
import { byPhase, embedUrl, GUIDES, ORDERED, PHASE_TITLES, parseLine, phaseNote } from "./guides.ts";

describe("handstand guides", () => {
	test("orders every guide by the leading phase number, 0 to 6", () => {
		const phases = byPhase(GUIDES);
		expect(phases.map((phase) => phase.number)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(phases.every((phase) => PHASE_TITLES[phase.number] === phase.title)).toBe(true);
		expect(ORDERED).toHaveLength(GUIDES.length);
		expect(new Set(GUIDES.map((guide) => guide.id)).size).toBe(GUIDES.length);
	});

	test("keeps phase order when the file is shuffled", () => {
		const press = GUIDES.find((guide) => guide.id === "press-prep-compression");
		const wrists = GUIDES.find((guide) => guide.id === "wrist-prep");
		if (press === undefined || wrists === undefined) throw new Error("missing fixture guides");
		expect(byPhase([press, wrists]).map((phase) => phase.guides[0]?.id)).toEqual(["wrist-prep", "press-prep-compression"]);
	});

	test("marks only the press as later", () => {
		expect(GUIDES.filter((guide) => !guide.okNow).map((guide) => guide.id)).toEqual(["press-prep-compression"]);
	});

	test("ships no transcripts", () => {
		expect(JSON.stringify(raw).toLowerCase()).not.toContain("transcript");
	});

	test("turns a trailing source into a timestamp link named for its video", () => {
		const wrists = GUIDES[0];
		if (wrists === undefined) throw new Error("no guides");
		expect(parseLine("Pulse in and out. ~10. (src: https://youtu.be/mSZWSQSSEjE?t=91)", wrists.videos)).toEqual({
			text: "Pulse in and out. ~10.",
			source: { url: "https://youtu.be/mSZWSQSSEjE?t=91", label: "1:31", videoTitle: "Wrist Strength & Mobility Exercises" },
		});
		expect(parseLine("Exhale. (src: https://gmb.io/handstand/)", []).source?.label).toBe("gmb.io");
		expect(parseLine("No source here.", []).source).toBeNull();
	});

	test("embeds YouTube videos without cookies", () => {
		expect(embedUrl({ title: "", channel: "", url: "https://www.youtube.com/watch?v=mSZWSQSSEjE" })).toBe("https://www.youtube-nocookie.com/embed/mSZWSQSSEjE");
	});

	test("notes a phase's qualifier but not its name", () => {
		const notes = Object.fromEntries(GUIDES.map((guide) => [guide.id, phaseNote(guide)]));
		expect(notes["wrist-prep"]).toBe("Every session");
		expect(notes["press-prep-compression"]).toBeNull();
		expect(notes["wall-walk"]).toBeNull();
	});
});
