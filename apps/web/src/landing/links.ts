const REPOSITORY = 'https://github.com/salasebas/yomi';

export const LINKS = {
	repository: REPOSITORY,
	license: `${REPOSITORY}/blob/main/LICENSE`,
	architecture: `${REPOSITORY}/blob/main/docs/architecture.md`,
	ocrQuality: `${REPOSITORY}/blob/main/apps/web/tests/README.md#check-ocr-quality`,
	issues: `${REPOSITORY}/issues`,
	/** The extension's latest build until the Chrome Web Store listing exists (#10). */
	download: `${REPOSITORY}/releases/latest/download/yomi-chrome.zip`,
	releases: `${REPOSITORY}/releases/latest`,
	playground: '/playground',
	privacy: '/privacy'
} as const;

export function issue(number: number): string {
	return `${REPOSITORY}/issues/${number}`;
}
