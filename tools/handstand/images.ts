const files = import.meta.glob<string>("./steps/*/*.webp", { eager: true, query: "?url", import: "default" });

export function stepImage(path: string | null): string | null {
	return path === null ? null : (files[`./steps/${path}`] ?? null);
}
