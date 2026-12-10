import type { FontUrl } from '@yomi/reader/lettering';

/** Each lettering font is a web-accessible resource, so a content script can fetch it on any site. */
export const letteringFontUrl: FontUrl = (font) =>
	new URL(`fonts/${font.file}`, browser.runtime.getURL('/')).href;
