import { useEffect, useState } from "react";
import { Button } from "../../src/kit/button.tsx";
import type { ToolSection } from "../../src/shell/tool-layout.tsx";
import styles from "./coffee.module.css";
import { type Brew, METHOD_LABELS, type Overview, TIME_ZONE } from "./types.ts";

const API = "/api/tools/coffee";

export const VIEWS: readonly ToolSection[] = [
	{ path: "/", label: "Brews" },
	{ path: "/beans", label: "Beans" },
];

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

function describe(error: unknown): string {
	if (error instanceof TypeError) return "Couldn't reach the server. Reload the page to sign in again.";
	return error instanceof Error ? error.message : String(error);
}

async function fetchOverview(): Promise<Overview> {
	let response: Response;
	try {
		response = await fetch(`${API}/overview`);
	} catch (error) {
		throw new Error(describe(error));
	}
	const json: unknown = await response.json().catch(() => null);
	if (!response.ok) throw new Error((json as { error?: string } | null)?.error ?? `Request failed with ${response.status}`);
	return json as Overview;
}

export function useOverview(): [Load<Overview>, () => void] {
	const [load, setLoad] = useState<Load<Overview>>({ status: "loading" });
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let live = true;
		setLoad({ status: "loading" });
		fetchOverview().then(
			(data) => live && setLoad({ status: "ready", data }),
			(error: unknown) => live && setLoad({ status: "error", message: describe(error) }),
		);
		return () => {
			live = false;
		};
	}, [attempt]);
	return [load, () => setAttempt((count) => count + 1)];
}

export function LoadState({ load, retry }: { load: Exclude<Load<unknown>, { status: "ready" }>; retry: () => void }) {
	if (load.status === "loading") return <div className={styles.loading} aria-busy="true" aria-label="Loading brews" />;
	return (
		<div className={styles.empty}>
			<p>{load.message}</p>
			<Button onClick={retry}>Try again</Button>
		</div>
	);
}

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const ratioFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

export const grams = (value: number) => `${decimal.format(value)} g`;
export const number = (value: number) => decimal.format(value);

export function dayLabel(date: string, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
	return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

export function clockTime(at: string): string {
	return new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE });
}

export function duration(seconds: number): string {
	return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const beanName = (brew: Brew) => brew.bean?.name ?? "Unknown beans";

export const ratio = (brew: Brew) => (brew.ratio === null ? null : `1:${ratioFormat.format(brew.ratio)}`);

export function recipe(brew: Brew): string {
	const out = brew.method === "espresso" ? brew.yieldG : brew.waterG;
	const parts = [brew.doseG === null ? null : `${grams(brew.doseG)} in`, out === null ? null : `${grams(out)} out`, ratio(brew), brew.totalTimeS === null ? null : duration(brew.totalTimeS)];
	return parts.filter((part) => part !== null).join(" · ");
}

export function settings(brew: Brew): string {
	const parts = [
		brew.grindSetting === null ? null : `Grind ${number(brew.grindSetting)}`,
		brew.grindAmountDeg === null ? null : `${number(brew.grindAmountDeg)}°`,
		brew.brewer,
		brew.tempC === null ? null : `${number(brew.tempC)} °C`,
		brew.rating === null ? null : `${brew.rating}/5`,
	];
	return parts.filter((part) => part !== null).join(" · ");
}

export function brewMeta(brew: Brew): string {
	return [METHOD_LABELS[brew.method], brew.brewedAt === null ? null : clockTime(brew.brewedAt), settings(brew) || null].filter((part) => part !== null).join(" · ");
}

export function daysOffRoast(roastDate: string, on: string): number {
	return Math.round((Date.parse(`${on}T12:00:00Z`) - Date.parse(`${roastDate}T12:00:00Z`)) / 86_400_000);
}
