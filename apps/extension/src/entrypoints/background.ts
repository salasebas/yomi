import {
	AREA_COMMANDS,
	CaptureTab,
	EnsureOffscreen,
	OpenSettings,
	sendAreaRequest,
	type CaptureTabResponse
} from '@/lib/messages';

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

async function captureVisibleTab(windowId: number): Promise<CaptureTabResponse> {
	try {
		const dataUrl = await browser.tabs.captureVisibleTab(windowId, { format: 'png' });
		return { kind: 'done', dataUrl };
	} catch (error) {
		return { kind: 'failed', message: error instanceof Error ? error.message : String(error) };
	}
}

export default defineBackground(() => {
	browser.runtime.onInstalled.addListener(({ reason }) => {
		if (reason === 'install') void browser.runtime.openOptionsPage();
	});

	browser.commands.onCommand.addListener((name, tab) => {
		const command = AREA_COMMANDS.find((candidate) => candidate === name);
		if (!command || tab?.id === undefined) return;
		sendAreaRequest(tab.id, { type: 'area', command }).catch((error: unknown) =>
			console.warn('Yomi does not run on this tab', { command, error })
		);
	});

	browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
		if (OpenSettings.safeParse(message).success) {
			void browser.runtime.openOptionsPage();
			return;
		}
		if (CaptureTab.safeParse(message).success) {
			if (!sender.tab?.active) {
				sendResponse({
					kind: 'failed',
					message: 'Switch back to this tab and try again.'
				} satisfies CaptureTabResponse);
				return;
			}
			void captureVisibleTab(sender.tab.windowId).then(sendResponse);
			return true;
		}
		if (!EnsureOffscreen.safeParse(message).success) return;
		ensureOffscreenDocument().then(
			() => sendResponse(true),
			(error: unknown) => sendResponse({ error: String(error) })
		);
		return true;
	});
});
