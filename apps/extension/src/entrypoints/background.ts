import {
	CaptureTab,
	EnsureOffscreen,
	ImageMenuItem,
	ImageMenuState,
	OpenSettings,
	OpenTermForm,
	ReadApiConnection,
	RunCommand,
	sendCommand,
	type CaptureTabResponse,
	type ImageMenuClick
} from '@/lib/messages';
import type { Browser } from 'wxt/browser';
import { loadApiConnection } from '@/lib/api-connection';
import { loadSettings, watchSettings } from '@/lib/settings';

let creating: Promise<void> | undefined;

function isOffscreenDocument(sender: Browser.runtime.MessageSender): boolean {
	return sender.url === browser.runtime.getURL('/offscreen.html');
}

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

/** Where a content script answers the menu; the extension's own pages have none. */
const MENU_PAGES = ['http://*/*', 'https://*/*', 'file:///*'];

function createImageMenu(): void {
	browser.contextMenus.create({
		id: 'translate' satisfies ImageMenuItem,
		title: 'Translate image',
		contexts: ['image'],
		documentUrlPatterns: MENU_PAGES
	});
	browser.contextMenus.create({
		id: 'toggle-original' satisfies ImageMenuItem,
		title: 'Show original',
		contexts: ['image'],
		documentUrlPatterns: MENU_PAGES,
		visible: false
	});
	browser.contextMenus.create({
		id: 'download' satisfies ImageMenuItem,
		title: 'Download translated image',
		contexts: ['image'],
		documentUrlPatterns: MENU_PAGES,
		visible: false
	});
	browser.contextMenus.create({
		id: 'download-all' satisfies ImageMenuItem,
		title: 'Download all translated images',
		contexts: ['image'],
		documentUrlPatterns: MENU_PAGES,
		visible: false
	});
}

/** Shows the menu while Yomi is enabled; a tab reveals the other items on a translated image. */
async function showImageMenu(enabled: boolean): Promise<void> {
	await Promise.all([
		browser.contextMenus.update('translate' satisfies ImageMenuItem, { visible: enabled }),
		browser.contextMenus.update('toggle-original' satisfies ImageMenuItem, { visible: false }),
		browser.contextMenus.update('download' satisfies ImageMenuItem, { visible: false }),
		browser.contextMenus.update('download-all' satisfies ImageMenuItem, { visible: false })
	]);
}

async function updateImageMenu({
	working,
	translated,
	showsOriginal,
	downloading,
	savingAll
}: ImageMenuState) {
	await Promise.all([
		browser.contextMenus.update('translate' satisfies ImageMenuItem, {
			title: translated ? 'Retranslate' : 'Translate image',
			enabled: !working
		}),
		browser.contextMenus.update('toggle-original' satisfies ImageMenuItem, {
			title: showsOriginal ? 'Show translation' : 'Show original',
			visible: translated
		}),
		browser.contextMenus.update('download' satisfies ImageMenuItem, {
			visible: translated,
			enabled: !downloading
		}),
		browser.contextMenus.update('download-all' satisfies ImageMenuItem, {
			visible: translated,
			enabled: !savingAll && !downloading
		})
	]);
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
		createImageMenu();
		void loadSettings().then((settings) => showImageMenu(settings.enabled));
		if (reason === 'install') void browser.runtime.openOptionsPage();
	});

	let enabled: boolean | undefined;
	watchSettings((settings) => {
		if (settings.enabled === enabled) return;
		enabled = settings.enabled;
		void showImageMenu(enabled);
	});

	browser.contextMenus.onClicked.addListener((info, tab) => {
		const item = ImageMenuItem.safeParse(info.menuItemId);
		if (!item.success || tab?.id === undefined) return;
		void browser.tabs.sendMessage(
			tab.id,
			{ type: 'image-menu-click', item: item.data } satisfies ImageMenuClick,
			{ frameId: info.frameId }
		);
	});

	browser.commands.onCommand.addListener((command, tab) => {
		const request = RunCommand.safeParse({ type: 'run-command', command });
		if (!request.success || tab?.id === undefined) return;
		sendCommand(tab.id, request.data.command).catch((error: unknown) =>
			console.warn('Yomi does not run on this tab', { command, error })
		);
	});

	browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
		if (ReadApiConnection.safeParse(message).success) {
			if (!isOffscreenDocument(sender)) return;
			void loadApiConnection().then(sendResponse);
			return true;
		}
		const term = OpenTermForm.safeParse(message);
		if (term.success && sender.tab?.id !== undefined) {
			const url = new URL(browser.runtime.getURL('/term.html'));
			url.hash = new URLSearchParams({ tab: String(sender.tab.id), id: term.data.id }).toString();
			void browser.windows.create({ url: url.href, type: 'popup', width: 400, height: 720 }).then(
				() => sendResponse(true),
				() => sendResponse(false)
			);
			return true;
		}
		if (OpenSettings.safeParse(message).success) {
			void browser.runtime.openOptionsPage();
			return;
		}
		const menuState = ImageMenuState.safeParse(message);
		if (menuState.success) {
			void updateImageMenu(menuState.data);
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
