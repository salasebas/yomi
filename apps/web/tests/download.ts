import { NO_NOTES } from '@yomi/engine';
import { LetteringPreferences } from '@yomi/reader/lettering';
import '../src/styles/global.css';
import { startInPageReader } from '../src/playground/in-page';

const output = document.querySelector('[role="status"]');
const downloadAll = document.querySelector<HTMLButtonElement>('#download-all');
const [first, second] = document.querySelectorAll('img');
if (!output || !downloadAll || !first || !second) throw new Error('Missing test controls');

const session = startInPageReader(
	{
		targetLanguage: 'en',
		translator: 'chrome',
		localModel: '',
		notes: NO_NOTES,
		autoTranslate: false,
		bubblesOnly: false,
		lettering: LetteringPreferences.parse({
			fonts: { en: 'bangers' },
			uppercase: true,
			outline: 'thick'
		}),
		resultLifetime: 'forever',
		hoverButtons: true,
		termButton: true,
		downloadButton: true
	},
	() => {},
	() => {}
);

first.src = '/samples/ja/openmantra-tojime_no_siora-004.jpg';
second.src = '/samples/ja/openmantra-balloon_dream-009.jpg';
await Promise.all([first.decode(), second.decode()]);
downloadAll.addEventListener('click', () => {
	const image = session.reader.images.find((candidate) => candidate.element === first);
	if (!image) throw new Error('Missing translated image');
	void session.reader.downloadAll(image);
	session.reader.translateElement(second);
});
downloadAll.disabled = false;
output.textContent = 'Ready';
