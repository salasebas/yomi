import { COMMAND_SHORTCUTS, isTypingTarget, type ReaderCommand } from '@yomi/reader';

/** Spelled the way Chrome lists an extension's shortcuts on this platform. */
export function shortcutKeys(key: string): string {
	return /Mac/.test(navigator.platform) ? `⌥⇧${key}` : `Alt+Shift+${key}`;
}

/** The command an Alt+Shift chord asks for, as the extension's default shortcuts map it. */
export function commandFor(event: KeyboardEvent): ReaderCommand | undefined {
	if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return undefined;
	if (event.repeat || isTypingTarget(event.target)) return undefined;
	return COMMAND_SHORTCUTS.find(({ key }) => key && event.code === `Key${key}`)?.command;
}
