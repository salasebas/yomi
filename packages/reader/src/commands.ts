/** What a keyboard shortcut or a menu asks the reader to do with the page. */
export const READER_COMMANDS = ['translate-image', 'translate-page', 'toggle-originals'] as const;

export type ReaderCommand = (typeof READER_COMMANDS)[number];

export interface CommandShortcut {
	readonly command: ReaderCommand;
	readonly description: string;
	/** The letter pressed with Alt and Shift by default. */
	readonly key: string;
}

/** Chrome suggests at most four shortcuts per extension; the user remaps them in `chrome://extensions/shortcuts`. */
export const COMMAND_SHORTCUTS: readonly CommandShortcut[] = [
	{ command: 'translate-image', description: 'Translate the image under the pointer', key: 'Y' },
	{ command: 'translate-page', description: 'Translate this page', key: 'P' },
	{
		command: 'toggle-originals',
		description: 'Switch all pages to the original and back',
		key: 'O'
	}
];

/** Held down, it shows the original of the image under the pointer. */
export const PEEK_KEY = 'Shift';

/** Keys pressed while the user types into a field belong to the field, not to the reader. */
export function isTypingTarget(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			target instanceof HTMLSelectElement)
	);
}
