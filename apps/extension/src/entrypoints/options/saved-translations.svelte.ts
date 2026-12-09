import {
	clearCachedPages,
	clearSeriesContexts,
	countCachedPages,
	forgetExpiredPages,
	indexedDbBytes,
	readHistory,
	type HistoryEntry,
	type ResultLifetime
} from '@yomi/engine';

const HISTORY_STEP = 10;

/** The translations saved in this browser, shared by the history and the storage cards. */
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
		await forgetExpiredPages(lifetime, Date.now());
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
