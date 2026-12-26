import { chromium, expect, test as base, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const samples = fileURLToPath(new URL('../../web/public/samples/ja', import.meta.url));
const SAMPLES = [
	'openmantra-balloon_dream-008.jpg',
	'openmantra-balloon_dream-013.jpg',
	'openmantra-boureisougi-004.jpg'
];

const test = base.extend<{ extensionOrigin: string; files: string }>({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext('', {
			channel: 'chromium',
			headless,
			reducedMotion: 'reduce',
			args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
		});
		try {
			await use(context);
		} finally {
			await context.close();
		}
	},
	extensionOrigin: async ({ context }, use) => {
		const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
		await use(`chrome-extension://${new URL(worker.url()).host}`);
	},
	// oxlint-disable-next-line no-empty-pattern -- Playwright requires a destructured first argument.
	files: async ({}, use) => {
		const directory = await mkdtemp(join(tmpdir(), 'yomi-files-'));
		try {
			await use(directory);
		} finally {
			await rm(directory, { recursive: true });
		}
	}
});

function storedZip(entries: readonly { name: string; data: Buffer }[]): Buffer {
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;
	for (const { name, data } of entries) {
		const fileName = Buffer.from(name);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt32LE(crc32(data), 14);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(fileName.length, 26);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		central.writeUInt16LE(20, 6);
		central.writeUInt32LE(crc32(data), 16);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(fileName.length, 28);
		central.writeUInt32LE(offset, 42);
		locals.push(local, fileName, data);
		centrals.push(central, fileName);
		offset += local.length + fileName.length + data.length;
	}
	const directory = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, directory, end]);
}

/** One page of Japanese text in a font the file does not embed, encoded with a standard map. */
function japaneseTextPdf(): Buffer {
	const content = 'BT /F1 60 Tf 30 200 Td <65E5672C8A9E> Tj ET';
	return pdfOf([
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 450] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
		`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
		'<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3 /Encoding /UniJIS-UTF16-H /DescendantFonts [6 0 R] >>',
		'<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 7 0 R >>',
		'<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 4 /FontBBox [-123 -257 1001 910] /ItalicAngle 0 /Ascent 709 /Descent -241 /CapHeight 709 /StemV 69 >>'
	]);
}

function squaresPdf(pages: number, lastHeight = 450): Buffer {
	const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
	const kids = Array.from({ length: pages }, (_, index) => `${3 + index * 2} 0 R`);
	objects.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`);
	for (let index = 0; index < pages; index += 1) {
		const content = `0 0 0 rg 50 ${50 + index * 50} 100 100 re f`;
		objects.push(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 ${index === pages - 1 ? lastHeight : 450}] /Contents ${4 + index * 2} 0 R >>`,
			`<< /Length ${content.length} >>\nstream\n${content}\nendstream`
		);
	}
	return pdfOf(objects);
}

function pdfOf(objects: readonly string[]): Buffer {
	let body = '%PDF-1.4\n';
	const offsets = objects.map((object, index) => {
		const offset = body.length;
		body += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const xref = body.length;
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(body);
}

async function openFile(page: Page, path: string): Promise<void> {
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Open file' }).click();
	await (await chooser).setFiles(path);
}

/**
 * Playwright's directory upload closes the page in Chromium, so the input gets the files a picked
 * folder would give it, whose paths a script cannot otherwise set.
 */
async function openFolder(
	page: Page,
	entries: readonly { readonly path: string; readonly base64: string }[]
): Promise<void> {
	await page.locator('input[webkitdirectory]').evaluate((input: HTMLInputElement, entries) => {
		const files = entries.map(({ path, base64 }) => {
			const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
			const file = new File([bytes], path.split('/').at(-1)!, {
				lastModified: 0
			});
			return Object.defineProperty(file, 'webkitRelativePath', {
				value: path
			});
		});
		Object.defineProperty(input, 'files', { value: files });
		input.dispatchEvent(new Event('change', { bubbles: true }));
	}, entries);
}

/** How many tabs keep a copy of the volume they have open. */
function keptVolumes(page: Page): Promise<number> {
	return page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('yomi-open-volumes');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const count = await new Promise<number>((resolve) => {
			const request = db.transaction('volumes').objectStore('volumes').count();
			request.onsuccess = () => resolve(request.result);
		});
		db.close();
		return count;
	});
}

/** Reloads once the tab's copy of the volume is saved, which then opens by itself. */
async function reload(page: Page): Promise<void> {
	await expect.poll(() => keptVolumes(page)).toBe(1);
	await page.reload();
}

async function closeVolume(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Close volume' }).click();
	await expect.poll(() => keptVolumes(page)).toBe(0);
}

/** The layout is a saved setting, so the strip shows some time after the click. */
async function showStrip(page: Page): Promise<void> {
	await page.getByRole('radio', { name: 'Long strip' }).click();
	await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0);
}

async function pageBytes(page: Page, number: number): Promise<number> {
	const image = page.getByRole('img', { name: `Page ${number}`, exact: true });
	const src = await image.getAttribute('src');
	return page.evaluate(async (url) => (await (await fetch(url!)).arrayBuffer()).byteLength, src);
}

async function uniquePages(count: number): Promise<Buffer[]> {
	const originals = await Promise.all(SAMPLES.map((name) => readFile(join(samples, name))));
	// Bytes after the end of a JPEG change its hash and size, not its picture, so every page is unique.
	return Array.from({ length: count }, (_, index) =>
		Buffer.concat([originals[index % originals.length]!, Buffer.alloc(index + 1)])
	);
}

async function writeVolume(path: string, pages: number): Promise<Buffer[]> {
	const images = await uniquePages(pages);
	await writeFile(
		path,
		storedZip(images.map((data, index) => ({ name: `${index + 1}.jpg`, data })))
	);
	return images;
}

interface SentJob {
	readonly bubblesOnly: boolean;
	readonly imageUrl: string;
	readonly pageUrl: string;
	readonly pageTitle: string;
}

/** Records the jobs the files page sends, and holds the answers while `heldAnswers` is an array. */
async function recordJobs(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const sent: unknown[] = [];
		Object.assign(globalThis, {
			sentJobs: sent,
			heldAnswers: undefined,
			answer: undefined
		});
		const connect = chrome.runtime.connect.bind(chrome.runtime);
		const recorded = (info: { name: string }) => {
			const port = connect(info);
			const post = port.postMessage.bind(port);
			let running: string | undefined;
			port.postMessage = (message: { kind?: string; jobId?: string; job?: unknown }) => {
				if (message.kind === 'translate') {
					sent.push(message.job);
					running = message.jobId;
				}
				post(message);
			};
			const listen = port.onMessage.addListener.bind(port.onMessage);
			port.onMessage.addListener = (listener: (message: unknown, port: never) => void) => {
				Object.assign(globalThis, {
					answer: (update: object) => listener({ ...update, jobId: running }, port as never)
				});
				listen((message: unknown, from: unknown) => {
					const held: (() => void)[] | undefined = Reflect.get(globalThis, 'heldAnswers');
					const deliver = () => listener(message, from as never);
					if (held) held.push(deliver);
					else deliver();
				});
			};
			return port;
		};
		Object.defineProperty(chrome.runtime, 'connect', { value: recorded });
	});
}

const sentJobs = (page: Page): Promise<SentJob[]> =>
	page.evaluate(() => Reflect.get(globalThis, 'sentJobs'));

function pagesOf(jobs: readonly SentJob[], images: readonly Buffer[]): number[] {
	const numbers = new Map(images.map((data, index) => [data.toString('base64'), index + 1]));
	return jobs.map(({ imageUrl }) => numbers.get(imageUrl.split(',')[1] ?? '') ?? 0);
}

/** Saves an empty translation of each job's image, so it shows as translated without a model. */
async function saveTranslations(page: Page, jobs: readonly SentJob[]): Promise<void> {
	const pages = jobs.map(({ imageUrl, pageUrl, pageTitle }) => ({
		imageKey: `sha256:${createHash('sha256').update(imageUrl).digest('hex')}`,
		target: 'en',
		bubblesOnly: false,
		pageUrl,
		pageTitle,
		savedAt: Date.now(),
		width: 1000,
		height: 1400,
		regions: []
	}));
	await page.evaluate(async (pages) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('yomi');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const transaction = db.transaction('pages', 'readwrite');
		for (const saved of pages) transaction.objectStore('pages').put(saved);
		await new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
		db.close();
	}, pages);
}

/** Opens a volume whose first five pages are already translated. */
async function openTranslated(page: Page, path: string): Promise<void> {
	await openFile(page, path);
	// Chromium for Testing has no Translator API, so each job fails at once and the next one starts.
	await expect.poll(async () => (await sentJobs(page)).length).toBe(5);
	await saveTranslations(page, await sentJobs(page));
	await reload(page);
	await expect(page.locator('[data-yomi-frame="done"]')).toHaveCount(1);
}

test('reads a CBZ in page order, right to left, and reopens it at the last page', async ({
	context,
	extensionOrigin,
	files
}) => {
	const images = await Promise.all(SAMPLES.map((name) => readFile(join(samples, name))));
	const archive = join(files, 'Siora v01.cbz');
	await writeFile(
		archive,
		storedZip([
			{ name: 'Siora/10.jpg', data: images[2]! },
			{ name: 'Siora/2.jpg', data: images[1]! },
			{ name: '__MACOSX/Siora/._1.jpg', data: Buffer.from('resource fork') },
			{ name: 'Siora/notes.txt', data: Buffer.from('not a page') },
			{ name: 'Siora/1.jpg', data: images[0]! }
		])
	);
	const page = await context.newPage();
	const errors: Error[] = [];
	page.on('pageerror', (error) => errors.push(error));
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);

	await expect(page.getByRole('heading', { name: 'Siora v01' })).toBeVisible();
	await expect(page.getByText('1 of 3')).toBeVisible();
	expect(await pageBytes(page, 1)).toBe(images[0]!.length);

	await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('2 of 3')).toBeVisible();
	expect(await pageBytes(page, 2)).toBe(images[1]!.length);
	await page.keyboard.press('ArrowRight');
	await expect(page.getByText('1 of 3')).toBeVisible();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('3 of 3')).toBeVisible();
	expect(await pageBytes(page, 3)).toBe(images[2]!.length);

	await page.getByRole('radio', { name: 'Double page' }).click();
	await expect(page.getByText('3 of 3')).toBeVisible();
	await page.getByRole('button', { name: 'Previous page' }).click();
	await expect(page.getByText('1–2 of 3')).toBeVisible();

	await reload(page);
	await expect(page.getByText('1–2 of 3')).toBeVisible();
	await expect(page.getByRole('radio', { name: 'Double page' })).toBeChecked();

	await closeVolume(page);
	await page.reload();
	await openFile(page, archive);
	await expect(page.getByText('1–2 of 3')).toBeVisible();
	expect(errors).toEqual([]);
});

test('renders the pages of a PDF', async ({ context, extensionOrigin, files }) => {
	const pdf = join(files, 'Squares.pdf');
	await writeFile(pdf, squaresPdf(2));
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, pdf);

	await expect(page.getByText('1 of 2')).toBeVisible();
	const first = page.getByRole('img', { name: 'Page 1', exact: true });
	await expect(first).toBeVisible();
	expect(
		await first.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])
	).toEqual([1365, 2048]);
});

test('draws the Japanese text of a PDF that embeds no font', async ({
	context,
	extensionOrigin,
	files
}) => {
	const pdf = join(files, 'Text.pdf');
	await writeFile(pdf, japaneseTextPdf());
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, pdf);

	const first = page.getByRole('img', { name: 'Page 1', exact: true });
	await expect(first).toBeVisible();
	const inked = await first.evaluate((image: HTMLImageElement) => {
		const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
		const drawing = canvas.getContext('2d')!;
		drawing.drawImage(image, 0, 0);
		const { data } = drawing.getImageData(0, 0, canvas.width, canvas.height);
		return data.some((value, index) => index % 4 === 0 && value < 128);
	});
	expect(inked).toBe(true);
});

test('reads the images of a folder in the order of their paths', async ({
	context,
	extensionOrigin
}) => {
	const images = await Promise.all(SAMPLES.map((name) => readFile(join(samples, name))));
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFolder(page, [
		{ path: 'Siora v02/ch 10/1.jpg', base64: images[2]!.toString('base64') },
		{ path: 'Siora v02/ch 2/10.jpg', base64: images[1]!.toString('base64') },
		{ path: 'Siora v02/ch 2/9.jpg', base64: images[0]!.toString('base64') },
		{ path: 'Siora v02/notes.txt', base64: '' }
	]);

	await expect(page.getByRole('heading', { name: 'Siora v02' })).toBeVisible();
	await expect(page.getByText('1 of 3')).toBeVisible();
	for (const [index, image] of images.entries()) {
		await expect(page.locator(`main img[alt="Page ${index + 1}"]`)).toHaveCount(1);
		const src = await page.locator(`main img[alt="Page ${index + 1}"]`).getAttribute('src');
		const bytes = await page.evaluate(
			async (url) => (await (await fetch(url!)).arrayBuffer()).byteLength,
			src
		);
		expect(bytes).toBe(image.length);
	}
});

test('says why a RAR archive does not open', async ({ context, extensionOrigin, files }) => {
	const archive = join(files, 'Siora.cbr');
	await writeFile(archive, 'Rar!\x1a\x07\x00');
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await expect(page.getByRole('alert')).toContainText('RAR');
	await expect(page.getByRole('button', { name: 'Open file' })).toBeEnabled();
});

test('keeps only the images near the page being read, in every layout', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Long.cbz');
	const images = await writeVolume(archive, 40);
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	const loaded = page.locator('main img');
	await expect(page.getByText('1 of 40')).toBeVisible();
	for (let turned = 1; turned < 30; turned += 1) await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('30 of 40')).toBeVisible();
	await expect(page.getByRole('img', { name: 'Page 30', exact: true })).toBeVisible();
	await expect(page.locator('main img[alt="Page 1"]')).toHaveCount(0);
	expect(await loaded.count()).toBeLessThanOrEqual(17);

	await showStrip(page);
	await expect(page.getByText('30 of 40')).toBeVisible();
	const strip = page.locator('html');
	for (let number = 29; number >= 1; number -= 1) {
		await page.locator(`[data-page="${number - 1}"]`).evaluate((slot) => slot.scrollIntoView());
		await expect(page.getByText(`${number} of 40`)).toBeVisible();
	}
	await expect(page.getByRole('img', { name: 'Page 1', exact: true })).toBeVisible();
	expect(await pageBytes(page, 1)).toBe(images[0]!.length);
	expect(await loaded.count()).toBeLessThanOrEqual(17);

	const before = await strip.evaluate((element) => element.scrollHeight);
	await page.locator('[data-page="12"]').evaluate((slot) => slot.scrollIntoView());
	await expect(page.getByText('13 of 40')).toBeVisible();
	await expect(page.locator('main img[alt="Page 1"]')).toHaveCount(0);
	expect(await strip.evaluate((element) => element.scrollHeight)).toBeCloseTo(before, -1);
});

test('translates the page shown and the next four, in order, and the page turned to first', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Chapter 3.cbz');
	const images = await writeVolume(archive, 20);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([1, 2, 3, 4, 5]);

	await page.evaluate(() => Object.assign(globalThis, { heldAnswers: [] }));
	await page.keyboard.press('ArrowLeft');
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([1, 2, 3, 4, 5, 6]);
	for (let turned = 2; turned < 12; turned += 1) await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('12 of 20')).toBeVisible();
	await expect(page.locator('main img[alt="Page 16"]')).toHaveCount(1);
	await page.evaluate(() => {
		const held: (() => void)[] = Reflect.get(globalThis, 'heldAnswers');
		Object.assign(globalThis, { heldAnswers: undefined });
		for (const deliver of held) deliver();
	});
	await expect
		.poll(async () => pagesOf(await sentJobs(page), images))
		.toEqual([1, 2, 3, 4, 5, 6, 12, 13, 14, 15, 16]);
});

test('O shows the original of both pages, and History names the file without a link', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Siora v03.cbz');
	await writeVolume(archive, 6);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openTranslated(page, archive);

	await page.getByRole('radio', { name: 'Double page' }).click();
	await expect(page.locator('[data-yomi-frame="done"]')).toHaveCount(2);
	const drawn = page.locator('[data-yomi-frame="done"] canvas');
	await expect(drawn).toHaveCount(2);
	const swapped = await page
		.getByRole('button', { name: 'Right to left' })
		.evaluate(async (button) => {
			const first = document.querySelector('main img[alt="Page 1"]')!;
			const left = (element: Element) => element.getBoundingClientRect().left;
			const frame = [...document.querySelectorAll('[data-yomi-frame="done"]')].find(
				(node) => Math.abs(left(node) - left(first)) < 1
			)!;
			const before = left(first);
			if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a direction button');
			button.click();
			await new Promise(requestAnimationFrame);
			return { moved: left(first) < before, offset: left(frame) - left(first) };
		});
	expect(swapped.moved).toBe(true);
	expect(swapped.offset).toBeCloseTo(0, 0);
	await page.keyboard.press('o');
	await expect(drawn).toHaveCount(0);
	await page.keyboard.press('o');
	await expect(drawn).toHaveCount(2);

	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html#history`);
	const entry = options.getByRole('listitem').filter({ hasText: 'Siora v03' });
	await expect(entry).toContainText('File on this device');
	await expect(entry).toContainText('5 images');
	await expect(entry.getByRole('link')).toHaveCount(0);
});

test('a term added on a page of a file is not offered for a site', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Siora v04.cbz');
	await writeVolume(archive, 6);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openTranslated(page, archive);

	await page.getByRole('img', { name: 'Page 1', exact: true }).hover();
	const opened = context.waitForEvent('page');
	await page.getByRole('button', { name: 'Add a term' }).click();
	const form = await opened;
	await expect(form.getByRole('textbox', { name: 'Translation' })).toBeVisible();
	await expect(form.getByRole('checkbox')).toHaveCount(0);
});

test('the popup opens the files page, also while Yomi is paused', async ({
	context,
	extensionOrigin
}) => {
	const popup = await context.newPage();
	await popup.goto(`${extensionOrigin}/popup.html`);
	await popup.getByRole('switch', { name: 'Enable Yomi' }).click();
	await expect(popup.getByText('Paused on every site.')).toBeVisible();
	const opened = context.waitForEvent('page');
	await popup.getByRole('button', { name: 'Read a file' }).click();
	await expect((await opened).getByRole('button', { name: 'Open folder' })).toBeVisible();
});

test('turning back a spread translates its first page before the second, which is already loaded', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Spread.cbz');
	const images = await writeVolume(archive, 12);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await page.getByRole('radio', { name: 'Double page' }).click();
	await page.getByRole('button', { name: 'Next page' }).click();
	await expect(page.getByText('3–4 of 12')).toBeVisible();
	await reload(page);
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([3, 4, 5, 6, 7, 8]);
	await expect(page.locator('main img[alt="Page 2"]')).toHaveCount(1);
	await expect(page.locator('main img[alt="Page 1"]')).toHaveCount(0);

	await page.keyboard.press('ArrowRight');
	await expect
		.poll(async () => pagesOf(await sentJobs(page), images))
		.toEqual([3, 4, 5, 6, 7, 8, 1, 2]);
});

test('in the long strip, O shows the originals of every page in the viewport', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Strip.cbz');
	await writeVolume(archive, 6);
	const page = await context.newPage();
	await page.setViewportSize({ width: 1000, height: 1900 });
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openTranslated(page, archive);
	await showStrip(page);

	const drawn = page.locator('[data-yomi-frame="done"] canvas');
	await expect(drawn).toHaveCount(5);
	await page.keyboard.press('o');
	await expect(drawn).toHaveCount(3);
	await expect(drawn.first()).not.toBeInViewport();
});

test('the long strip reopens at a short last page, and translates the page above it first', async ({
	context,
	extensionOrigin,
	files
}) => {
	const pdf = join(files, 'Short end.pdf');
	await writeFile(pdf, squaresPdf(3, 60));
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, pdf);
	await expect.poll(async () => (await sentJobs(page)).length).toBe(3);
	const images = (await sentJobs(page)).map(({ imageUrl }) =>
		Buffer.from(imageUrl.split(',')[1]!, 'base64')
	);
	await showStrip(page);
	await expect(page.locator('main img')).toHaveCount(3);
	await page.locator('html').evaluate((strip) => strip.scrollTo(0, strip.scrollHeight));
	await expect(page.getByText('3 of 3')).toBeVisible();
	await reload(page);
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([2, 3]);
	await expect(page.getByText('3 of 3')).toBeVisible();
});

test('a damaged image says so and does not hold back the pages after it', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Damaged.cbz');
	const images = await uniquePages(3);
	images[0] = Buffer.from('not an image');
	await writeFile(
		archive,
		storedZip(images.map((data, index) => ({ name: `${index + 1}.jpg`, data })))
	);
	const page = await context.newPage();
	await page.setViewportSize({ width: 1000, height: 1900 });
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await showStrip(page);
	await expect(page.getByText('Page 1 could not be read')).toBeVisible();

	await reload(page);
	await expect(page.getByText('Page 1 could not be read')).toBeVisible();
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([2, 3]);
});

test('O hides a translation while the model still writes it, and it stays hidden', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Stream.cbz');
	await writeVolume(archive, 1);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await page.evaluate(() => Object.assign(globalThis, { heldAnswers: [] }));
	await openFile(page, archive);
	await expect.poll(async () => (await sentJobs(page)).length).toBe(1);
	const answer = (update: object) =>
		page.evaluate((update) => Reflect.get(globalThis, 'answer')(update), update);
	const box = { x1: 100, y1: 100, x2: 400, y2: 400 };
	const region = {
		kind: 'bubble',
		bubble: box,
		texts: [box],
		source: 'え',
		translation: 'Eh?'
	};
	const size = { width: 1000, height: 1400 };
	await answer({
		kind: 'bubble',
		bubble: { index: 0, ...size, region, patches: [] }
	});

	const drawn = page.locator('[data-yomi-frame] canvas');
	await expect(drawn).toHaveCount(1);
	await page.keyboard.press('o');
	await expect(drawn).toHaveCount(0);
	await answer({
		kind: 'done',
		result: {
			page: { ...size, regions: [region] },
			patches: [],
			fromCache: false
		}
	});
	await expect(page.locator('[data-yomi-frame="done"]')).toHaveCount(1);
	await expect(drawn).toHaveCount(0);
	await page.keyboard.press('o');
	await expect(drawn).toHaveCount(1);
});

test('a folder reopened in the long strip translates the first page in the viewport first', async ({
	context,
	extensionOrigin
}) => {
	const images = await uniquePages(8);
	const folder = images.map((data, index) => ({
		path: `Siora v05/${index + 1}.jpg`,
		base64: data.toString('base64')
	}));
	const page = await context.newPage();
	await page.setViewportSize({ width: 1000, height: 1900 });
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openFolder(page, folder);
	await showStrip(page);
	const strip = page.locator('html');
	await expect(async () => {
		await strip.evaluate((element) => element.scrollTo(0, element.scrollHeight));
		await expect(page.getByText('8 of 8')).toBeVisible({ timeout: 500 });
	}).toPass();

	await reload(page);
	await expect(page.getByText('8 of 8')).toBeVisible();
	await expect.poll(async () => pagesOf(await sentJobs(page), images)).toEqual([7, 8]);
});

test('the long strip reopens at a page too near the end to reach the top', async ({
	context,
	extensionOrigin,
	files
}) => {
	const pdf = join(files, 'Tall screen.pdf');
	await writeFile(pdf, squaresPdf(3));
	const page = await context.newPage();
	await page.setViewportSize({ width: 1000, height: 2600 });
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, pdf);
	await showStrip(page);
	const strip = page.locator('html');
	const settled = async () => {
		await expect(page.locator('main img')).toHaveCount(3);
		await strip.evaluate(async (element) => {
			await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode()));
			for (let frame = 0; frame < 5; frame += 1) await new Promise(requestAnimationFrame);
		});
	};
	await settled();
	await expect(page.getByText('1 of 3')).toBeVisible();
	await strip.evaluate((element) =>
		element.scrollTo(0, (element.scrollHeight - element.clientHeight) / 2)
	);
	await expect(page.getByText('2 of 3')).toBeVisible();

	await reload(page);
	await settled();
	await expect(page.getByText('2 of 3')).toBeVisible();

	await page.getByRole('radio', { name: 'Single page' }).click();
	await expect(page.getByText('2 of 3')).toBeVisible();
	await showStrip(page);
	await settled();
	await expect(page.getByText('2 of 3')).toBeVisible();
});

test('the arrow keys turn pages right after a click on a layout', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Keys.cbz');
	await writeVolume(archive, 6);
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await page.getByRole('radio', { name: 'Double page' }).click();
	await page.getByRole('radio', { name: 'Single page' }).click();
	await page.keyboard.press('ArrowLeft');
	await expect(page.getByRole('button', { name: '2 of 6', exact: true })).toBeVisible();

	await page.getByRole('button', { name: 'Right to left' }).click();
	await expect(page.getByRole('button', { name: 'Left to right' })).toBeVisible();
	await page.keyboard.press('ArrowRight');
	await expect(page.getByRole('button', { name: '3 of 6', exact: true })).toBeVisible();
});

test('the page picker goes to a page by its picture or its number, in every layout', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Picker.cbz');
	await writeVolume(archive, 20);
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);

	await page.getByRole('button', { name: '1 of 20' }).click();
	const current = page.getByRole('button', { name: 'Go to page 1', exact: true });
	await expect(current).toBeFocused();
	await expect(page.locator('[data-slot="popover-content"] img').first()).toBeVisible();
	await page.getByRole('button', { name: 'Go to page 7', exact: true }).click();
	await expect(page.getByRole('img', { name: 'Page 7', exact: true })).toBeVisible();

	await showStrip(page);
	await page.getByRole('button', { name: '7 of 20' }).click();
	await page.getByRole('spinbutton', { name: 'Page number' }).fill('15');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: '15 of 20' })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Page 15', exact: true })).toBeInViewport();
	await page.getByRole('radio', { name: 'Double page' }).click();
	await page.getByRole('button', { name: '15–16 of 20' }).click();
	await page.getByRole('button', { name: 'Go to page 4', exact: true }).click();
	await page.setViewportSize({ width: 320, height: 400 });
	await page.getByRole('button', { name: '3–4 of 20' }).click();
	await expect(page.getByRole('button', { name: 'Go', exact: true })).toBeInViewport({ ratio: 1 });
	const last = page.getByRole('button', { name: 'Go to page 20' });
	await last.scrollIntoViewIfNeeded();
	await expect(last).toBeInViewport({ ratio: 0.99 });
	await last.click();
	await expect(page.getByRole('button', { name: '19–20 of 20' })).toBeVisible();
});

test('a page returned to after its image was freed shows its translation without a new job', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Return.cbz');
	const images = await writeVolume(archive, 20);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openTranslated(page, archive);
	const goTo = async (from: number, to: number) => {
		await page.getByRole('button', { name: `${from} of 20` }).click();
		await page.getByRole('spinbutton', { name: 'Page number' }).fill(String(to));
		await page.keyboard.press('Enter');
	};
	await goTo(1, 20);
	await expect(page.locator('main img[alt="Page 1"]')).toHaveCount(0);
	await goTo(20, 1);
	await expect(page.locator('[data-yomi-frame="done"] canvas')).toHaveCount(1);
	expect(pagesOf(await sentJobs(page), images).filter((number) => number === 1)).toHaveLength(1);
	for (const bubblesOnly of [true, false]) {
		await goTo(1, 20);
		await expect(page.locator('main img[alt="Page 1"]')).toHaveCount(0);
		await page.evaluate(async (bubblesOnly) => {
			const { settings } = await chrome.storage.local.get('settings');
			await chrome.storage.local.set({ settings: { ...settings, bubblesOnly } });
		}, bubblesOnly);
		await goTo(20, 1);
		await expect(page.locator('[data-yomi-frame="done"] canvas')).toHaveCount(1);
		const jobs = await sentJobs(page);
		expect(jobs.filter((job) => job.imageUrl === jobs[0]?.imageUrl).at(-1)?.bubblesOnly).toBe(
			bubblesOnly
		);
	}
});

test('translations move and change in the same frame as their pages', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Together.cbz');
	await writeVolume(archive, 6);
	const page = await context.newPage();
	await recordJobs(page);
	await page.goto(`${extensionOrigin}/files.html`);
	await openTranslated(page, archive);
	const leftBehind = await page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				const old = document.querySelector('[data-yomi-frame]');
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = () => resolve(old?.isConnected ? 1 : 0);
				requestAnimationFrame(() => {
					window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
					port2.postMessage(undefined);
				});
			})
	);
	expect(leftBehind).toBe(0);

	await showStrip(page);
	await expect(page.locator('[data-yomi-frame="done"] canvas').first()).toBeVisible();
	const moved = await page.evaluate(() => {
		const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;
		const canvas = '[data-yomi-frame="done"] canvas';
		const before = top(canvas);
		window.scrollBy(0, 100);
		return before - top(canvas);
	});
	expect(moved).toBeCloseTo(100, 0);
});

test('closing a volume deletes the copy a reload would open', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Closed.cbz');
	await writeVolume(archive, 3);
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);
	await reload(page);
	await expect(page.getByRole('heading', { name: 'Closed' })).toBeVisible();
	await page.evaluate(() => {
		const remove = IDBObjectStore.prototype.delete;
		IDBObjectStore.prototype.delete = function (key) {
			if (this.name !== 'volumes') return remove.call(this, key);
			IDBObjectStore.prototype.delete = remove;
			throw new Error('Storage unavailable');
		};
	});
	await page.getByRole('button', { name: 'Close volume' }).click();
	await expect(page.getByText(/Could not delete the local copy/)).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Closed' })).toBeVisible();
	await closeVolume(page);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Open file' })).toBeVisible();
});

test('a duplicate reader tab owns its own file across reloads', async ({
	context,
	extensionOrigin,
	files
}) => {
	const first = await context.newPage();
	await first.goto(extensionOrigin + '/files.html');
	const a = join(files, 'First.cbz');
	const b = join(files, 'Second.cbz');
	await writeVolume(a, 2);
	await writeVolume(b, 3);
	await openFile(first, a);
	await expect.poll(() => keptVolumes(first)).toBe(1);
	const duplicate = context.waitForEvent('page', (page) => page.url() === first.url());
	await first.evaluate(async () => {
		const tab = await chrome.tabs.getCurrent();
		if (tab?.id === undefined) throw new Error('No tab');
		await chrome.tabs.duplicate(tab.id);
	});
	const second = await duplicate;
	await expect(second.getByRole('button', { name: 'Open file' })).toBeVisible();
	await openFile(second, a);
	await second.getByRole('button', { name: 'Next page' }).click();
	await expect(second.getByText('2 of 2')).toBeVisible();
	await first.reload();
	await expect(first.getByText('1 of 2')).toBeVisible();
	await second.getByRole('button', { name: 'Close volume' }).click();
	await openFile(second, b);
	await expect.poll(() => keptVolumes(first)).toBe(2);
	await Promise.all([first.reload(), second.reload()]);
	await expect(first.getByRole('heading', { name: 'First' })).toBeVisible();
	await expect(second.getByRole('heading', { name: 'Second' })).toBeVisible();
	await second.getByRole('button', { name: 'Close volume' }).click();
	await reload(first);
	await expect(first.getByRole('heading', { name: 'First' })).toBeVisible();
});

test('a reload keeps the current page even while the bookmark write is pending', async ({
	context,
	extensionOrigin,
	files
}) => {
	const archive = join(files, 'Pending.cbz');
	await writeVolume(archive, 3);
	const page = await context.newPage();
	await page.goto(extensionOrigin + '/files.html');
	await openFile(page, archive);
	await expect(page.getByText('1 of 3')).toBeVisible();
	await page.evaluate(() => {
		const set = chrome.storage.local.set.bind(chrome.storage.local);
		Object.defineProperty(chrome.storage.local, 'set', {
			value: (values: Record<string, unknown>) =>
				'readingPositions' in values ? new Promise(() => {}) : set(values)
		});
	});
	await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('2 of 3')).toBeVisible();
	await reload(page);
	await expect(page.getByText('2 of 3')).toBeVisible();
});
