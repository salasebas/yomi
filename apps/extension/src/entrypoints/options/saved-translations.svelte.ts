import {
	clearCachedPages,
	clearSeriesContexts,
	countCachedPages,
	forgetExpired,
	forgetHistoryEntry,
	indexedDbBytes,
	readHistory,
	restoreHistoryEntry,
	type ForgottenEntry,
	type HistoryEntry,
	type ResultLifetime
} from '@yomi/engine';

const HISTORY_STEP = 10;

const counts = new Intl.NumberFormat();

export function pagesLabel(pages: number): string {
	return `${counts.format(pages)} ${pages === 1 ? 'page' : 'pages'}`;
}

/** The translations saved in this browser, shared by the history, the storage and the sidebar. */
export class SavedTranslations {
	/** Undefined until the first count. */
	pages = $state<number>();
	/** Undefined in a browser that does not report it. */
	bytes = $state<number>();
	history = $state.raw<readonly HistoryEntry[]>([]);
	moreHistory = $state(false);
	private historyLimit = HISTORY_STEP;

	async refresh(): Promise<void> {
		const [pages, bytes, history] = await Promise.all([
			countCachedPages(),
			indexedDbBytes(),
			readHistory(this.historyLimit)
		]);
		this.pages = pages;
		this.bytes = bytes;
		this.history = history.entries;
		this.moreHistory = history.more;
	}

	async forgetExpired(lifetime: ResultLifetime): Promise<void> {
		await forgetExpired(lifetime, Date.now());
		await this.refresh();
	}

	async forget(entry: HistoryEntry): Promise<ForgottenEntry> {
		const forgotten = await forgetHistoryEntry(entry);
		await this.refresh();
		return forgotten;
	}

	async restore(forgotten: ForgottenEntry): Promise<void> {
		await restoreHistoryEntry(forgotten);
		await this.refresh();
	}

	async showMoreHistory(): Promise<void> {
		this.historyLimit += HISTORY_STEP;
		await this.refresh();
	}

	async clear(): Promise<void> {
		await Promise.all([clearCachedPages(), clearSeriesContexts()]);
		await this.refresh();
	}
}
