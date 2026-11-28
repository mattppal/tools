import { ToolLayout } from "../../src/shell/tool-layout.tsx";
import styles from "./coffee.module.css";
import { type BeanSettings, localDate, METHOD_LABELS, METHODS } from "./types.ts";
import { dayLabel, daysOffRoast, LoadState, recipe, settings, useOverview, VIEWS } from "./ui.tsx";

function beanMeta(bean: BeanSettings, today: string): string {
	const roasted = bean.roastDate === null ? null : `Roasted ${dayLabel(bean.roastDate, { month: "short", day: "numeric" })} · ${daysOffRoast(bean.roastDate, today)} days off roast`;
	return [bean.roaster, roasted, `${bean.brews} ${bean.brews === 1 ? "brew" : "brews"}`].filter((part) => part !== null).join(" · ");
}

function BeanRow({ bean, today }: { bean: BeanSettings; today: string }) {
	const lasts = METHODS.flatMap((method) => {
		const brew = bean.last[method];
		return brew === undefined ? [] : [{ method, brew }];
	});
	return (
		<li className={styles.beanRow}>
			<span className={styles.rowTitle}>{bean.name}</span>
			<span className={styles.meta}>{beanMeta(bean, today)}</span>
			{lasts.map(({ method, brew }) => (
				<span key={method} className={styles.lastSettings}>
					{[`Last ${METHOD_LABELS[method].toLowerCase()} ${dayLabel(brew.brewedOn, { month: "short", day: "numeric" })}`, recipe(brew), settings(brew)].filter((part) => part !== "").join(" · ")}
				</span>
			))}
			{bean.notes === "" ? null : <span className={styles.lastSettings}>{bean.notes}</span>}
		</li>
	);
}

export function BeansPage() {
	const [load, retry] = useOverview();
	const today = localDate(new Date());
	return (
		<ToolLayout title="Beans" sections={VIEWS}>
			<div className={styles.page}>
				{load.status !== "ready" ? (
					<LoadState load={load} retry={retry} />
				) : load.data.beans.length === 0 ? (
					<p className={styles.empty}>No beans yet. Espresso coach adds them.</p>
				) : (
					<ul className={styles.list}>
						{load.data.beans.map((bean) => (
							<BeanRow key={bean.id} bean={bean} today={today} />
						))}
					</ul>
				)}
			</div>
		</ToolLayout>
	);
}
