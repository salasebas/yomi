import type { TranslationProvenance } from './provenance';
import 'fake-indexeddb/auto';
import { afterEach, expect, spyOn, test } from 'bun:test';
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
	const translate = await prepareNano(page, 'es');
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
		const translate = await prepareNano(page, 'es');
		await translate([line], partial);
	}
	const english = await prepareNano(page, 'en');
	await english(['三'], partial);
	const other = await prepareNano('https://reader.example/manga/hiroya/1', 'es');
	await other(['五'], partial);
	const privatePage = await prepareNano(page, 'es', undefined, true);
	await privatePage(['六'], partial);
	const next = await prepareNano(page, 'es');
	await next(['四'], partial);
	expect(prompts[3]).not.toContain('Tercera');
	expect(prompts[4]).not.toContain('Tercera');
	expect(prompts[6]).toContain('二 → Segunda');
	expect(prompts[6]).toContain('三 → Tercera');
	expect(prompts[6]).not.toMatch(/Primera|English|Otro manga|Privada/);
});

test.each(['{"1":"Hola"}', '{"1":"Hola","2":"またね"}', '{"1":"Hola","2":"Hasta luego, niño/a"}'])(
	'Chrome replaces the entire rejected page %s',
	async (raw) => {
		const destroyed = install(async () => raw);
		installPack();
		const translate = await prepareNano(page, 'es');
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
	const translate = await prepareNano(page, 'es');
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
	const translate = await prepareNano(page, 'es', controller.signal);
	const answer = translate(texts, partial);
	await started.promise;
	controller.abort();
	await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
	expect(destroyed()).toBe(true);
});

test.each(['nano', 'unavailable', 'timeout', 'rejected', 'failed'] as const)(
	'identical output identifies the translator and timing for %s',
	async (scenario) => {
		installPack();
		if (scenario !== 'unavailable')
			install(async () => {
				if (scenario === 'timeout') throw new DOMException('timed out', 'TimeoutError');
				if (scenario === 'failed') throw new Error('private diagnostic');
				if (scenario === 'rejected') return 'private malformed response';
				return '{"1":"Buenas","2":"Adiós"}';
			});
		const outcomes: TranslationProvenance[] = [];
		const translate = await prepareNano(page, 'es', undefined, false, (result) =>
			outcomes.push(result)
		);
		expect(await translate(texts, partial)).toEqual(['Buenas', 'Adiós']);
		expect(outcomes).toEqual([
			scenario === 'nano'
				? { actual: 'nano', elapsedMs: expect.any(Number) }
				: {
						actual: 'chrome',
						elapsedMs: expect.any(Number),
						fallback: { reason: scenario, elapsedMs: expect.any(Number) }
					}
		]);
	}
);

test('a rejected answer cannot claim a Chrome result without its pack', async () => {
	install(async () => '{}');
	const outcomes: TranslationProvenance[] = [];
	const translate = await prepareNano(page, 'es', undefined, false, (result) =>
		outcomes.push(result)
	);
	await expect(translate(texts, partial)).rejects.toBeInstanceOf(NanoSetupError);
	expect(outcomes).toEqual([]);
});

test('Chrome time excludes the rejected prompt and the pack check', async () => {
	let now = 0;
	const clock = spyOn(performance, 'now').mockImplementation(() => now);
	try {
		install(async () => {
			now += 780;
			return '{}';
		});
		installPack();
		Object.assign(Translator, {
			availability: async () => {
				now += 45;
				return 'available';
			}
		});
		const outcomes: TranslationProvenance[] = [];
		const translate = await prepareNano(page, 'es', undefined, false, (result) =>
			outcomes.push(result)
		);
		await translate(texts, partial);
		expect(outcomes).toEqual([
			{ actual: 'chrome', elapsedMs: 0, fallback: { reason: 'rejected', elapsedMs: 780 } }
		]);
	} finally {
		clock.mockRestore();
	}
});

test('a delayed availability check still lets Nano translate', async () => {
	install(async () => '{"1":"Hola"}');
	const check = Promise.withResolvers<Availability>();
	spyOn(LanguageModel, 'availability').mockReturnValue(check.promise);
	const preparing = prepareNano(page, 'es');
	await Bun.sleep(1);
	check.resolve('available');
	const translate = await preparing;
	expect(await translate(['こんにちは'], partial)).toEqual(['Hola']);
});

test('a stalled check falls back once and ignores late availability', async () => {
	installPack();
	install(async () => '{"1":"Hola"}');
	const create = spyOn(LanguageModel, 'create');
	const check = Promise.withResolvers<Availability>();
	spyOn(LanguageModel, 'availability').mockReturnValue(check.promise);
	const outcomes: TranslationProvenance[] = [];
	const translate = await prepareNano(page, 'es', undefined, false, (result) =>
		outcomes.push(result)
	);
	expect(await translate(['こんにちは'], partial)).toEqual(['Buenas']);
	check.resolve('available');
	await Bun.sleep(1);
	expect(create).not.toHaveBeenCalled();
	expect(outcomes).toEqual([
		{
			actual: 'chrome',
			elapsedMs: expect.any(Number),
			fallback: { reason: 'availability-timeout', elapsedMs: expect.any(Number) }
		}
	]);
});

test('cancelling a stalled check stops preparation before the pack check', async () => {
	installPack();
	install(async () => '{}');
	const pack = spyOn(Translator, 'availability');
	spyOn(LanguageModel, 'availability').mockReturnValue(new Promise(() => {}));
	const controller = new AbortController();
	const preparing = prepareNano(page, 'es', controller.signal);
	controller.abort();
	await expect(preparing).rejects.toMatchObject({ name: 'AbortError' });
	expect(pack).not.toHaveBeenCalled();
}, 1000);

test.each(['unavailable', 'failed'] as const)(
	'availability reports %s separately',
	async (reason) => {
		installPack();
		install(async () => '{}');
		const check = spyOn(LanguageModel, 'availability');
		if (reason === 'failed') check.mockRejectedValue(new Error('private diagnostic'));
		else check.mockResolvedValue('unavailable');
		const outcomes: TranslationProvenance[] = [];
		const translate = await prepareNano(page, 'es', undefined, false, (result) =>
			outcomes.push(result)
		);
		await translate(['こんにちは'], partial);
		expect(outcomes).toEqual([
			{
				actual: 'chrome',
				elapsedMs: expect.any(Number),
				fallback: { reason, elapsedMs: expect.any(Number) }
			}
		]);
	}
);
