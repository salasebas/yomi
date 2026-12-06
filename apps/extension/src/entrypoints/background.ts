import { READER_COMMANDS } from '@yomi/reader/commands';
import { z } from 'zod';
import { EnsureOffscreen, ImageMenuAction, OpenSettings, type TabRequest } from '@/lib/messages';
import { loadSettings, watchSettings } from '@/lib/settings';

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

const IMAGE_MENU = [
	{ id: 'translate', title: 'Translate image' },
	{ id: 'original', title: 'Show original' }
] as const satisfies readonly { id: z.infer<typeof ImageMenuAction>; title: string }[];

async function createImageMenu(): Promise<void> {
	const { enabled } = await loadSettings();
	await browser.contextMenus.removeAll();
	for (const { id, title } of IMAGE_MENU) {
		browser.contextMenus.create({ id, title, contexts: ['image'], visible: enabled });
	}
}

function showImageMenu(visible: boolean): void {
	for (const { id } of IMAGE_MENU) void browser.contextMenus.update(id, { visible });
}

/** A tab opened before Yomi was installed or turned on has no content script to answer. */
function sendToTab(tabId: number, request: TabRequest, frameId?: number): void {
	browser.tabs.sendMessage(tabId, request, { frameId }).catch(() => {});
}

export default defineBackground(() => {
	browser.runtime.onInstalled.addListener(({ reason }) => {
		void createImageMenu();
		if (reason === 'install') void browser.runtime.openOptionsPage();
	});

	watchSettings((settings) => showImageMenu(settings.enabled));

	browser.contextMenus.onClicked.addListener((info, tab) => {
		const action = ImageMenuAction.safeParse(info.menuItemId);
		if (!action.success || tab?.id === undefined) return;
		sendToTab(tab.id, { type: 'image-menu', action: action.data }, info.frameId);
	});

	browser.commands.onCommand.addListener((name, tab) => {
		const command = z.enum(READER_COMMANDS).safeParse(name);
		if (!command.success || tab?.id === undefined) return;
		sendToTab(tab.id, { type: 'command', command: command.data }, 0);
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
