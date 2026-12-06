import {
	createChromeTranslator,
	GlossaryTerm,
	termsForPage,
	translateWithTerms,
	type TargetLanguage
} from '@yomi/engine';
import references from '../src/playground/openmantra-text.json';

/** Names from the OpenMantra pages, with the reference translation's spelling. */
const TERMS = [
	['園山みずき', 'Mizuki Sonoyama'],
	['相川', 'Aikawa'],
	['烏丸', 'Karasuma'],
	['桜野ツバメ', 'Tsubame Sakurano'],
	['枢', 'Kururu'],
	['トルティヤー', 'Tortillano'],
	['レーネ', 'Lene'],
	['メル', 'Mel'],
	['エンゼルメイク', 'Angel Makeup'],
	['お姉ちゃん', 'Sis']
].map(([source, target]) => GlossaryTerm.parse({ source, target }));

const button = document.querySelector<HTMLButtonElement>('#measure');
const status = document.querySelector('[role="status"]');
const output = document.querySelector('pre');
if (!button || !status || !output) throw new Error('Missing test controls');

const texts = Object.values(references)
	.flat()
	.map((line) => line.ja)
	.filter((text) => TERMS.some((term) => text.includes(term.source)));

/** Translates each text on its own and counts the texts whose placeholders did not survive. */
async function measure(target: TargetLanguage) {
	const translator = await createChromeTranslator(target);
	const lines = [];
	for (const text of texts) {
		const calls: string[][] = [];
		const [translation] = await translateWithTerms({
			texts: [text],
			terms: termsForPage({ terms: TERMS, texts: [text], site: location.hostname }),
			translate: async (batch) => {
				calls.push([...batch]);
				return Promise.all(batch.map((line) => translator.translate(line)));
			}
		});
		lines.push({
			source: text,
			sent: calls[0]?.[0],
			translation,
			placeholdersKept: calls.length === 1
		});
	}
	translator.destroy();
	return {
		target,
		texts: lines.length,
		placeholdersKept: lines.filter((line) => line.placeholdersKept).length,
		lines
	};
}

button.disabled = false;
status.textContent = 'Ready';
button.addEventListener('click', async () => {
	button.disabled = true;
	status.textContent = 'Measuring';
	const report = [await measure('es'), await measure('en')];
	output.textContent = JSON.stringify(report, null, 2);
	status.textContent = 'Complete';
});
