export function percent(loaded: number, total: number): number {
	return Math.floor((100 * loaded) / Math.max(1, total));
}
