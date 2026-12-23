import { NO_NOTES } from '@yomi/engine';
import { LetteringPreferences } from '@yomi/reader/lettering';
import { startInPageReader } from '../src/playground/in-page';

const button = document.querySelector('button');
const output = document.querySelector('[role="status"]');
const strip = document.querySelector('img');
if (!button || !output || !strip) throw new Error('Missing test controls');

const settings = {
	targetLanguage: 'es',
	translator: 'chrome',
	localModel: '',
	notes: NO_NOTES,
	resultLifetime: 'forever',
	autoTranslate: false,
	hoverButtons: true,
	termButton: true,
	downloadButton: true,
	bubblesOnly: false,
	lettering: LetteringPreferences.parse({})
} as const;
const session = startInPageReader(
	settings,
	() => {},
	() => {}
);

const sample = new URL('/samples/ja/variant-tojime_no_siora-009-011-strip.jpg', location.origin);
sample.searchParams.set('responsiveness-test', crypto.randomUUID());
strip.src = sample.href;
output.textContent = 'Ready';
button.disabled = false;

button.addEventListener('click', () => {
	button.disabled = true;
	const started = performance.now();
	let previous = started;
	let maxGap = 0;

	const timer = window.setInterval(() => {
		const now = performance.now();
		maxGap = Math.max(maxGap, now - previous);
		previous = now;
		const status = session.reader.images[0]?.status;
		const elapsed = `${Math.round(now - started)} ms elapsed`;
		const gap = `${Math.round(maxGap)} ms largest timer gap`;
		if (status?.kind === 'done') {
			output.textContent = `${maxGap < 2000 ? 'PASS' : 'FAIL'} · Translation complete · ${gap} · ${elapsed}`;
		} else if (status?.kind === 'failed') {
			output.textContent = `FAIL · ${status.error.message}`;
		} else if (now - started >= 180_000) {
			output.textContent = `FAIL · Translation timed out · ${gap}`;
		} else {
			output.textContent = `Translating · ${gap} · ${elapsed}`;
			return;
		}
		clearInterval(timer);
	}, 100);
	session.reader.updateSettings({ ...settings, autoTranslate: true });
});
