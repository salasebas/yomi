import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'bun:test';
import { clearSeriesContexts } from '../storage/database';
import { prepareNano, NanoSetupError } from './nano';

const page = 'https://reader.example/manga/suzume/1';
const texts = ['こんにちは', 'またね'];
function partial() {
	throw new Error('A partial answer reached the reader');
}

function install(prompt: (input: string, options: LanguageModelPromptOptions) => Promise<string>) {
	let destroyed = false;
	Object.assign(globalThis, {
		LanguageModel: {
			availability: async () => 'available',
			create: async () => ({
				prompt,
				destroy() {
					destroyed = true;
				}
			})
		}
	});
	return () => destroyed;
}

function installPack() {
	Object.assign(globalThis, {
		Translator: {
			availability: async () => 'available',
			create: async () => ({
				translate: async (text: string) =>
					new Map([
						['こんにちは', 'Buenas'],
						['またね', 'Adiós'],
						['難しいことはわかっています', 'Sé que es difícil.'],
						['でもどうしても姉にお化粧をしてあげたくて', 'Pero quiero maquillar a mi hermana.']
					]).get(text)
			})
		}
	});
}

afterEach(async () => {
	Reflect.deleteProperty(globalThis, 'LanguageModel');
	Reflect.deleteProperty(globalThis, 'LanguageDetector');
	Reflect.deleteProperty(globalThis, 'Translator');
	await clearSeriesContexts();
});

test('a valid page follows bubble numbers even when the model writes them out of order', async () => {
	const destroyed = install(async () => '{"2":"Hasta luego","1":"Hola"}');
	const { page: translate } = await prepareNano(page, 'es');
	expect(await translate(texts, partial)).toEqual(['Hola', 'Hasta luego']);
	expect(destroyed()).toBe(true);
});

test('Nano sees only the two latest pages of the current series in the target language', async () => {
	const prompts: string[] = [];
	const answers = ['Primera', 'Segunda', 'Tercera', 'English', 'Otro manga', 'Privada', 'Cuarta'];
	install(async (input) => {
		prompts.push(input);
		return JSON.stringify({ '1': answers.shift() });
	});
	for (const line of ['一', '二', '三']) {
		const { page: translate } = await prepareNano(page, 'es');
		await translate([line], partial);
	}
	const { page: english } = await prepareNano(page, 'en');
	await english(['三'], partial);
	const { page: other } = await prepareNano('https://reader.example/manga/hiroya/1', 'es');
	await other(['五'], partial);
	const { page: privatePage } = await prepareNano(page, 'es', undefined, true);
	await privatePage(['六'], partial);
	const { page: next } = await prepareNano(page, 'es');
	await next(['四'], partial);
	expect(prompts[3]).not.toContain('Tercera');
	expect(prompts[4]).not.toContain('Tercera');
	expect(prompts[6]).toContain('二 → Segunda');
	expect(prompts[6]).toContain('三 → Tercera');
	expect(prompts[6]).not.toMatch(/Primera|English|Otro manga|Privada/);
});

test('Nano translates one bubble with the rest of the page as context', async () => {
	let prompt = '';
	install(async (input) => {
		prompt = input;
		return '{"1":"Nos vemos"}';
	});
	const { bubble } = await prepareNano(page, 'es');
	expect(await bubble({ texts, translations: ['Hola', 'Chau'], index: 1 })).toBe('Nos vemos');
	expect(prompt).toContain('こんにちは → Hola');
	expect(prompt).toContain('1. またね');
	expect(prompt).not.toContain('Chau');
});

test.each(['{"1":"Hola"}', '{"1":"Hola","2":"またね"}', '{"1":"Hola","2":"Hasta luego, niño/a"}'])(
	'Chrome replaces the entire rejected page %s',
	async (raw) => {
		const destroyed = install(async () => raw);
		installPack();
		const { page: translate } = await prepareNano(page, 'es');
		expect(await translate(texts, partial)).toEqual(['Buenas', 'Adiós']);
		expect(destroyed()).toBe(true);
	}
);

test('the pack replaces a whole page detected as English on a Spanish job', async () => {
	install(
		async () =>
			'{"1":"I know this is a difficult request.","2":"I really want to do the makeup for my older sister."}'
	);
	Object.assign(globalThis, {
		LanguageDetector: {
			availability: async () => 'available',
			create: async () => ({
				detect: async () => [{ detectedLanguage: 'en', confidence: 0.67 }],
				destroy() {}
			})
		}
	});
	installPack();
	const { page: translate } = await prepareNano(page, 'es');
	expect(
		await translate(
			['難しいことはわかっています', 'でもどうしても姉にお化粧をしてあげたくて'],
			partial
		)
	).toEqual(['Sé que es difícil.', 'Pero quiero maquillar a mi hermana.']);
});

test('preparation fails before image processing without either model', async () => {
	await expect(prepareNano(page, 'es')).rejects.toBeInstanceOf(NanoSetupError);
});

test('cancelling a pending prompt releases the model without starting the fallback', async () => {
	const controller = new AbortController();
	const started = Promise.withResolvers<void>();
	const destroyed = install(async (_, options) => {
		started.resolve();
		return new Promise<string>((_, reject) =>
			options.signal?.addEventListener('abort', () => reject(options.signal?.reason), {
				once: true
			})
		);
	});
	const { page: translate } = await prepareNano(page, 'es', controller.signal);
	const answer = translate(texts, partial);
	await started.promise;
	controller.abort();
	await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
	expect(destroyed()).toBe(true);
});
