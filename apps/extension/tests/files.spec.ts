import { chromium, expect, test as base, type Page } from '@playwright/test';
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

/** A ZIP archive whose entries are stored uncompressed, as most CBZ files are. */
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

/** A PDF with one filled square per page, on pages of 300 × 450 points. */
function squaresPdf(pages: number): Buffer {
	const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
	const kids = Array.from({ length: pages }, (_, index) => `${3 + index * 2} 0 R`);
	objects.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`);
	for (let index = 0; index < pages; index += 1) {
		const content = `0 0 0 rg 50 ${50 + index * 50} 100 100 re f`;
		objects.push(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 450] /Contents ${4 + index * 2} 0 R >>`,
			`<< /Length ${content.length} >>\nstream\n${content}\nendstream`
		);
	}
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

async function pageBytes(page: Page, number: number): Promise<number> {
	const image = page.getByRole('img', { name: `Page ${number}`, exact: true });
	const src = await image.getAttribute('src');
	return page.evaluate(async (url) => (await (await fetch(url!)).arrayBuffer()).byteLength, src);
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

	await page.reload();
	await openFile(page, archive);
	await expect(page.getByText('1–2 of 3')).toBeVisible();
	await expect(page.getByRole('radio', { name: 'Double page' })).toBeChecked();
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

test('translates the page shown without a click', async ({ context, extensionOrigin, files }) => {
	const archive = join(files, 'Chapter 3.cbz');
	const images = await Promise.all(SAMPLES.map((name) => readFile(join(samples, name))));
	await writeFile(
		archive,
		storedZip(images.map((data, index) => ({ name: `${index + 1}.jpg`, data })))
	);
	const page = await context.newPage();
	await page.goto(`${extensionOrigin}/files.html`);
	await openFile(page, archive);

	await expect(page.getByText('1 of 3')).toBeVisible();
	// Chromium for Testing has no Translator API, so the translation of the page shown fails at once.
	await expect(page.getByText('Could not translate')).toBeVisible();
});
