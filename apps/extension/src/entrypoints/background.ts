import { EnsureOffscreen, OpenSettings } from '@/lib/messages';

let creating: Promise<void> | undefined;

async function ensureOffscreenDocument(): Promise<void> {
	const existing = await browser.runtime.getContexts({
		contextTypes: [browser.runtime.ContextType.OFFSCREEN_DOCUMENT]
	});
	if (existing.length > 0) return;
	creating ??= browser.offscreen
		.createDocument({
			url: browser.runtime.getURL('/offscreen.html'),
			reasons: [browser.offscreen.Reason.WORKERS, browser.offscreen.Reason.BLOBS],
			justification: 'Runs the on-device models that read and translate manga images.'
		})
		.finally(() => (creating = undefined));
	await creating;
}

export default defineBackground(() => {
	browser.runtime.onInstalled.addListener(({ reason }) => {
		if (reason === 'install') void browser.runtime.openOptionsPage();
	});

	browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
		if (OpenSettings.safeParse(message).success) {
			void browser.runtime.openOptionsPage();
			return;
		}
		if (!EnsureOffscreen.safeParse(message).success) return;
		ensureOffscreenDocument().then(
			() => sendResponse(true),
			(error: unknown) => sendResponse({ error: String(error) })
		);
		return true;
	});
});
