import { type ReactNode, useLayoutEffect, useRef } from "react";
import { IconButton } from "../../src/kit/button.tsx";
import { Link, navigate, useToolPath } from "../../src/router.tsx";
import { Icon } from "../../src/shell/icons.tsx";
import { ToolLayout } from "../../src/shell/tool-layout.tsx";
import { byPhase, embedUrl, GUIDES, type Guide, ORDERED, parseLine, PHASE_TITLES, phaseNote, phaseNumber, type Source, sourceOf, type Step, type Video } from "./guides.ts";
import { stepImage } from "./images.ts";
import styles from "./handstand.module.css";

const BASE = "/handstand";

function GuideList() {
	return (
		<div className={styles.page}>
			<p className={styles.lede}>Stop for the day if your back tightens up.</p>
			{byPhase(GUIDES).map((phase) => (
				<section key={phase.number} className={styles.phase} aria-labelledby={`phase-${phase.number}`}>
					<h2 id={`phase-${phase.number}`} className={styles.phaseTitle}>
						<span className={styles.phaseNumber}>{phase.number}</span>
						{phase.title}
					</h2>
					<ul className={styles.list}>
						{phase.guides.map((guide) => {
							const note = guide.okNow ? phaseNote(guide) : "Later, not now";
							return (
								<li key={guide.id}>
									<Link href={`${BASE}/${guide.id}`} className={styles.guideLink} data-later={!guide.okNow || undefined}>
										<span className={styles.guideText}>
											<span className={styles.guideTitle}>{guide.title}</span>
											{note === null ? null : <span className={styles.guideNote}>{note}</span>}
										</span>
										<Icon name="chevron-right" className={styles.chevron} />
									</Link>
								</li>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}

function SourceLink({ source }: { source: Source | null }) {
	if (source === null) return null;
	return (
		<>
			{" "}
			<a
				href={source.url}
				target="_blank"
				rel="noreferrer"
				className={styles.source}
				aria-label={source.videoTitle === null ? source.label : `${source.videoTitle} at ${source.label}`}
			>
				{source.label}
			</a>
		</>
	);
}

function Block({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className={styles.block}>
			<h3 className={styles.blockTitle}>{title}</h3>
			{children}
		</section>
	);
}

function Bullets({ lines, videos }: { lines: string[]; videos: Video[] }) {
	return (
		<ul className={styles.bullets}>
			{lines.map((line) => {
				const { text, source } = parseLine(line, videos);
				return (
					<li key={line}>
						{text}
						<SourceLink source={source} />
					</li>
				);
			})}
		</ul>
	);
}

function Steps({ steps, videos }: { steps: Step[]; videos: Video[] }) {
	const images = steps.map((step) => stepImage(step.image));
	return (
		<ol className={styles.steps} data-images={images.some((image) => image !== null) || undefined}>
			{steps.map((step, index) => {
				const image = images[index] ?? null;
				return (
					<li key={`${index}-${step.text}`} className={styles.step}>
						{image === null ? null : <img className={styles.stepImage} src={image} alt={step.alt ?? ""} width={1280} height={720} loading="lazy" decoding="async" />}
						<p className={styles.stepText}>
							<span className={styles.stepNumber}>{index + 1}</span>
							<span>
								{step.text}
								<SourceLink source={step.source === null ? null : sourceOf(step.source, videos)} />
							</span>
						</p>
					</li>
				);
			})}
		</ol>
	);
}

function GuideView({ guide }: { guide: Guide }) {
	const top = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		top.current?.scrollIntoView({ block: "start" });
	}, [guide.id]);
	const index = ORDERED.indexOf(guide);
	const previous = ORDERED[index - 1];
	const next = ORDERED[index + 1];
	const number = phaseNumber(guide.phase);
	const note = phaseNote(guide);
	const [lead] = guide.videos;
	const embed = lead === undefined ? null : embedUrl(lead);
	return (
		<div ref={top} className={styles.page}>
			<div className={styles.guideNav}>
				<Link href={BASE} className={styles.back}>
					<Icon name="back" />
					All guides
				</Link>
				<div className={styles.stepper}>
					<IconButton label="Previous guide" size="sm" disabled={previous === undefined} onClick={() => previous && navigate(`${BASE}/${previous.id}`)}>
						<Icon name="back" />
					</IconButton>
					<IconButton label="Next guide" size="sm" disabled={next === undefined} onClick={() => next && navigate(`${BASE}/${next.id}`)}>
						<Icon name="chevron-right" />
					</IconButton>
				</div>
			</div>
			<header className={styles.header}>
				<p className={styles.eyebrow}>
					Phase {number} · {PHASE_TITLES[number]}
					{note === null ? null : ` · ${note}`}
				</p>
				<h2 className={styles.title}>{guide.title}</h2>
				{guide.okNow ? null : <p className={styles.later}>Later, not now.</p>}
				<p className={styles.purpose}>{guide.purpose}</p>
			</header>
			{lead === undefined || embed === null ? null : (
				<div className={styles.video}>
					<iframe
						src={embed}
						title={lead.title}
						loading="lazy"
						allow="encrypted-media; picture-in-picture; fullscreen"
						referrerPolicy="strict-origin-when-cross-origin"
					/>
				</div>
			)}
			<Block title="Setup">
				<p className={styles.text}>{guide.setup}</p>
			</Block>
			<Block title="Steps">
				<Steps steps={guide.steps} videos={guide.videos} />
			</Block>
			{guide.cues.length === 0 ? null : (
				<Block title="Cues">
					<Bullets lines={guide.cues} videos={guide.videos} />
				</Block>
			)}
			{guide.mistakes.length === 0 ? null : (
				<Block title="Mistakes">
					<Bullets lines={guide.mistakes} videos={guide.videos} />
				</Block>
			)}
			<Block title="Dose">
				<p className={styles.text}>{guide.dose}</p>
			</Block>
			<Block title="Move on when">
				<p className={styles.text}>{guide.advanceTest}</p>
			</Block>
			<Block title="Safety">
				<p className={styles.text}>{guide.safety}</p>
			</Block>
			<Block title="Videos">
				<ul className={styles.links}>
					{guide.videos.map((video) => (
						<li key={video.url}>
							<a href={video.url} target="_blank" rel="noreferrer" className={styles.external}>
								<span className={styles.linkTitle}>{video.title}</span>
								<span className={styles.linkMeta}>{video.channel}</span>
							</a>
						</li>
					))}
				</ul>
			</Block>
			{guide.writtenSources.length === 0 ? null : (
				<Block title="Reading">
					<ul className={styles.links}>
						{guide.writtenSources.map((url) => (
							<li key={url}>
								<a href={url} target="_blank" rel="noreferrer" className={styles.external}>
									<span className={styles.linkTitle}>{readable(url)}</span>
								</a>
							</li>
						))}
					</ul>
				</Block>
			)}
		</div>
	);
}

function readable(href: string): string {
	const url = new URL(href);
	const path = url.pathname.replace(/\/$/, "").replace(/\.pdf$/, " (PDF)");
	return `${url.hostname.replace(/^www\./, "")}${path}`;
}

export default function Handstand() {
	const id = useToolPath().split("/")[1] ?? "";
	const guide = GUIDES.find((item) => item.id === id);
	return <ToolLayout title="Handstand">{guide === undefined ? <GuideList /> : <GuideView guide={guide} />}</ToolLayout>;
}
