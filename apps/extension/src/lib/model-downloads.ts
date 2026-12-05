import type { DownloadProgress } from '@yomi/engine';
import { ensureOffscreen, MODELS_PORT, type ModelsRequest, type ModelsResponse } from './messages';

/** Downloads a model in the offscreen document, so it keeps going after the page closes. */
export async function downloadInOffscreen(
	modelId: string,
	onProgress: (progress: DownloadProgress) => void
): Promise<void> {
	await ensureOffscreen();
	const port = browser.runtime.connect({ name: MODELS_PORT });
	try {
		await new Promise<void>((resolve, reject) => {
			port.onMessage.addListener((message: ModelsResponse) => {
				if (message.modelId !== modelId) return;
				if (message.kind === 'progress') onProgress(message.progress);
				if (message.kind === 'done') resolve();
				if (message.kind === 'failed') reject(new Error(message.message));
			});
			port.onDisconnect.addListener(() => reject(new Error('Yomi restarted during the download.')));
			port.postMessage({ kind: 'download', modelId } satisfies ModelsRequest);
		});
	} finally {
		port.disconnect();
	}
}
