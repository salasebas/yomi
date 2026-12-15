import type { DownloadProgress } from '@yomi/engine';

/** Model downloads as the app that runs the models reports them. */
export interface ModelDownloads {
	/** The bytes held so far, while the model downloads. */
	progress(modelId: string): DownloadProgress | undefined;
	error(modelId: string): string | undefined;
	stop(modelId: string): void;
	/** Starts the download, or joins the one running; `from` shows until the first report. */
	download(modelId: string, from: DownloadProgress): Promise<void>;
}
