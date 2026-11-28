import { useState } from "react";
import { ToolLayout } from "../../src/shell/tool-layout.tsx";
import styles from "./coffee.module.css";
import { type Brew, METHOD_LABELS } from "./types.ts";
import { beanName, brewMeta, clockTime, dayLabel, duration, grams, LoadState, number, ratio, recipe, useOverview, VIEWS } from "./ui.tsx";

function byDay(brews: Brew[]): { day: string; brews: Brew[] }[] {
	const days: { day: string; brews: Brew[] }[] = [];
	for (const brew of brews) {
		const last = days.at(-1);
		if (last?.day === brew.brewedOn) last.brews.push(brew);
		else days.push({ day: brew.brewedOn, brews: [brew] });
	}
	return days;
}

function details(brew: Brew): [string, string][] {
	const rows: [string, string | null][] = [
		["Method", METHOD_LABELS[brew.method]],
		["Brewed", brew.brewedAt === null ? dayLabel(brew.brewedOn) : `${dayLabel(brew.brewedOn)}, ${clockTime(brew.brewedAt)}`],
		["Beans", brew.bean === null ? "Unknown" : [brew.bean.name, brew.bean.roaster].filter((part) => part !== null).join(" · ")],
		["Roasted", brew.bean?.roastDate == null ? null : dayLabel(brew.bean.roastDate, { month: "short", day: "numeric", year: "numeric" })],
		["Dose", brew.doseG === null ? null : grams(brew.doseG)],
		["Yield", brew.yieldG === null ? null : grams(brew.yieldG)],
		["Water", brew.waterG === null ? null : grams(brew.waterG)],
		["Ratio", ratio(brew)],
		["Time", brew.totalTimeS === null ? null : duration(brew.totalTimeS)],
		["Machine", brew.machine],
		["Brewer", brew.brewer],
		["Grinder", brew.grinder],
		["Grind", brew.grindSetting === null ? null : number(brew.grindSetting)],
		["Grind amount", brew.grindAmountDeg === null ? null : `${number(brew.grindAmountDeg)}°`],
		["Inner burr", brew.innerBurr === null ? null : String(brew.innerBurr)],
		["Basket", brew.basket],
		["Temperature", brew.tempC === null ? null : `${number(brew.tempC)} °C`],
		["Bloom", brew.bloomG === null && brew.bloomS === null ? null : [brew.bloomG === null ? null : grams(brew.bloomG), brew.bloomS === null ? null : duration(brew.bloomS)].filter((part) => part !== null).join(" · ")],
		["Pours", brew.pourSchedule || null],
		["Taste", brew.taste.length === 0 ? null : brew.taste.join(", ")],
		["Tasting notes", brew.tasteNotes || null],
		["Rating", brew.rating === null ? null : `${brew.rating} of 5`],
		["Notes", brew.notes || null],
		["Logged by", brew.createdBy === "espresso" ? "Espresso coach" : brew.createdBy],
	];
	return rows.filter((row): row is [string, string] => row[1] !== null);
}

function BrewDetails({ brew }: { brew: Brew }) {
	return (
		<div className={styles.details}>
			<dl className={styles.facts}>
				{details(brew).map(([label, value]) => (
					<div key={label} className={styles.fact}>
						<dt>{label}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			{brew.photoUrl === null ? null : (
				<a className={styles.photo} href={brew.photoUrl} target="_blank" rel="noreferrer">
					<img src={brew.photoUrl} alt={`${beanName(brew)}, ${dayLabel(brew.brewedOn)}`} />
				</a>
			)}
		</div>
	);
}

export function BrewsPage() {
	const [load, retry] = useOverview();
	const [selected, setSelected] = useState<Brew | null>(null);
	const [open, setOpen] = useState(false);
	return (
		<ToolLayout
			title="Coffee"
			sections={VIEWS}
			panel={selected === null ? undefined : { label: "Details", open, onOpenChange: setOpen, content: <BrewDetails brew={selected} /> }}
		>
			<div className={styles.page}>
				{load.status !== "ready" ? (
					<LoadState load={load} retry={retry} />
				) : load.data.brews.length === 0 ? (
					<p className={styles.empty}>No brews yet. Espresso coach logs them.</p>
				) : (
					byDay(load.data.brews).map(({ day, brews }) => (
						<section key={day} className={styles.day} aria-labelledby={`day-${day}`}>
							<h2 id={`day-${day}`} className={styles.dayTitle}>
								{dayLabel(day)}
							</h2>
							<ul className={styles.list}>
								{brews.map((brew) => (
									<li key={brew.id}>
										<button
											type="button"
											className={styles.brewRow}
											aria-pressed={selected?.id === brew.id}
											onClick={() => {
												setSelected(brew);
												setOpen(true);
											}}
										>
											<span className={styles.rowMain}>
												<span className={styles.rowTitle}>{beanName(brew)}</span>
												<span className={styles.meta}>{brewMeta(brew)}</span>
											</span>
											<span className={styles.recipe}>{recipe(brew)}</span>
										</button>
									</li>
								))}
							</ul>
						</section>
					))
				)}
			</div>
		</ToolLayout>
	);
}
