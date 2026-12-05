import data from "./guides.json";

export type Video = { title: string; url: string; channel: string };

export type Step = { text: string; source: string | null } & ({ image: string; alt: string } | { image: null; alt?: null });

export type Guide = {
	id: string;
	title: string;
	phase: string;
	okNow: boolean;
	purpose: string;
	setup: string;
	steps: Step[];
	cues: string[];
	mistakes: string[];
	dose: string;
	advanceTest: string;
	safety: string;
	videos: Video[];
	writtenSources: string[];
};

export type Phase = { number: number; title: string; guides: Guide[] };

export type Line = { text: string; source: Source | null };

export type Source = { url: string; label: string; videoTitle: string | null };

export const PHASE_TITLES: Record<number, string> = {
	0: "Prep",
	1: "Straight line at the wall",
	2: "Finger balance and exit",
	3: "Freestanding hold",
	4: "Into a handstand from standing",
	5: "Leg shapes",
	6: "Press",
};

export const GUIDES: Guide[] = data;

export function phaseNumber(phase: string): number {
	const match = /^(\d+)/.exec(phase);
	if (match?.[1] === undefined) throw new Error(`Phase "${phase}" has no leading number`);
	return Number(match[1]);
}

export function phaseNote(guide: Guide): string | null {
	const note = /\(([^)]*)\)/.exec(guide.phase)?.[1]?.trim();
	if (note === undefined || note.toLowerCase() === PHASE_TITLES[phaseNumber(guide.phase)]?.toLowerCase()) return null;
	return note.charAt(0).toUpperCase() + note.slice(1);
}

export function byPhase(guides: Guide[]): Phase[] {
	const phases = new Map<number, Guide[]>();
	for (const guide of guides) {
		const number = phaseNumber(guide.phase);
		phases.set(number, [...(phases.get(number) ?? []), guide]);
	}
	return [...phases]
		.sort(([a], [b]) => a - b)
		.map(([number, list]) => ({ number, title: PHASE_TITLES[number] ?? `Phase ${number}`, guides: list }));
}

export const ORDERED: Guide[] = byPhase(GUIDES).flatMap((phase) => phase.guides);

function videoId(url: URL): string | null {
	if (url.hostname === "youtu.be") return url.pathname.slice(1) || null;
	if (url.hostname.endsWith("youtube.com")) return url.searchParams.get("v");
	return null;
}

export function embedUrl(video: Video): string | null {
	const id = videoId(new URL(video.url));
	return id === null ? null : `https://www.youtube-nocookie.com/embed/${id}`;
}

function clock(seconds: number): string {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function sourceOf(href: string, videos: Video[]): Source {
	const url = new URL(href);
	const id = videoId(url);
	if (id === null) return { url: href, label: url.hostname.replace(/^www\./, ""), videoTitle: null };
	const videoTitle = videos.find((video) => videoId(new URL(video.url)) === id)?.title ?? null;
	const seconds = Number(url.searchParams.get("t") ?? "");
	return { url: href, label: Number.isFinite(seconds) && seconds > 0 ? clock(seconds) : "Video", videoTitle };
}

export function parseLine(line: string, videos: Video[]): Line {
	const match = /\s*\(src:\s*(\S+)\)\s*$/.exec(line);
	if (match?.[1] === undefined) return { text: line, source: null };
	return { text: line.slice(0, match.index), source: sourceOf(match[1], videos) };
}
