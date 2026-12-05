---
name: tool-handstand
description: "The Handstand tool at /handstand. Matt's handstand drill guides, phase by phase, with cues, doses and videos. Use when changing tools/handstand/ or its guide content."
---

# Handstand

A view-only reference of Matt's handstand drill guides. Static content bundled with the client: no API, no database, no bot route.

## UI

`index.tsx` reads the guide id from `useToolPath()`.

| Path | Page |
| --- | --- |
| `/handstand` | Every guide grouped by phase, 0 to 6, by the leading number in `phase`. A row shows the title and the phase's qualifier, such as "Every session". A guide with `okNow: false` reads "Later, not now" in muted text. |
| `/handstand/<id>` | One guide: phase, title, purpose, the first video embedded from youtube-nocookie.com, then setup, steps, cues, mistakes, dose, "Move on when" (`advanceTest`), safety, every video as a link with its channel, and written sources. Previous and next step through the guides in phase order. An unknown id shows the list. |

Each step shows its number, text and source link, and its image when it has one. The image sits above the text, and beside it (2:3 columns) once the steps list is 560px wide; the layout is a container query. Images load lazily in a 16:9 box, letterboxed, never cropped. A step without an image is text only.

A step's `source`, and a cue or mistake that ends in `(src: <url>)`, shows a small link after the text: the timestamp (`1:31`) for a YouTube `t=` link, labelled with that video's title for screen readers, or the host name otherwise.

## Content

`guides.json` is an array of guides: `id`, `title`, `phase`, `okNow`, `purpose`, `setup`, `steps[{ text, source, image, alt, frameAt? }]`, `cues[]`, `mistakes[]`, `dose`, `advanceTest`, `safety`, `videos[{ title, url, channel }]`, `writtenSources[]`. `guides.ts` types it. To change a guide, edit the file and open a PR.

- `phase` starts with its number, then ` - `, then text. A parenthetical, such as `(every session)`, becomes the row's qualifier unless it only repeats the phase name.
- Phase names live in `PHASE_TITLES` in `guides.ts`. A new phase number needs an entry there.
- A step's `source` is its citation URL or null. `image` is a path under `steps/`, `<guide id>/<NN>.webp` with the 1-based step number in two digits, or null. `alt` describes the body position in the frame: required with an image, left out without one. `frameAt` is coach's record of the frame time in seconds; the page ignores it.
- Step images are WebP, 1280x720 (a vertical frame keeps its ratio with a 1280 long edge), under 150 KB each and never over 300 KB. `images.ts` imports them with `import.meta.glob`, so Vite fingerprints them into `/assets/`, served immutable behind Access and cached by the service worker for offline use. `handstand.test.ts` fails on an image without a file or alt text, or a file no step uses.
- Never add transcripts or `transcriptFile` paths. `handstand.test.ts` fails if the word "transcript" appears in the file.
