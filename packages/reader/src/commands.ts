/** What a keyboard shortcut or the popup asks the reader to do with the page. */
export const READER_COMMANDS = [
	'translate-image',
	'select-area',
	'repeat-area',
	'toggle-originals',
	'translate-page'
] as const;

export type ReaderCommand = (typeof READER_COMMANDS)[number];

export interface CommandShortcut {
	readonly command: ReaderCommand;
	readonly description: string;
	/** The letter pressed with Alt and Shift by default; undefined when only the user can assign one. */
	readonly key: string | undefined;
}

/**
 * Chrome refuses to load an extension that suggests more than four shortcuts, so `translate-page`,
 * a button in the popup, suggests none. Chrome keeps Alt+Shift with A, B, C, D, I, N, P,
 * R, T, W, X and Z for itself on Windows or Linux:
 * https://source.chromium.org/chromium/chromium/src/+/main:chrome/browser/ui/accelerator_table.cc
 */
export const COMMAND_SHORTCUTS: readonly CommandShortcut[] = [
	{ command: 'translate-image', description: 'Translate the image under the pointer', key: 'M' },
	{ command: 'select-area', description: 'Select an area to translate', key: 'Y' },
	{ command: 'repeat-area', description: 'Translate the last area again', key: 'L' },
	{
		command: 'toggle-originals',
		description: 'Switch all pages to the original and back',
		key: 'O'
	},
	{ command: 'translate-page', description: 'Translate this page', key: undefined }
];

/** Held down, it shows the original of the image or area under the pointer. */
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
