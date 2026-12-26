import { z } from 'zod';

const KEY = 'readingPositions';
const MAX_VOLUMES = 200;

const Positions = z
	.record(z.string(), z.object({ page: z.number().int().nonnegative(), readAt: z.number() }))
	.catch({});

async function loadPositions(): Promise<z.infer<typeof Positions>> {
	const stored = await browser.storage.local.get(KEY);
	return Positions.parse(stored[KEY] ?? {});
}

/** The index of the page the reader last had open in the volume. */
export async function loadReadingPosition(volumeId: string): Promise<number | undefined> {
	return (await loadPositions())[volumeId]?.page;
}

export async function saveReadingPosition(volumeId: string, page: number): Promise<void> {
	const positions = { ...(await loadPositions()), [volumeId]: { page, readAt: Date.now() } };
	const kept = Object.entries(positions)
		.sort(([, a], [, b]) => b.readAt - a.readAt)
		.slice(0, MAX_VOLUMES);
	await browser.storage.local.set({ [KEY]: Object.fromEntries(kept) });
}
