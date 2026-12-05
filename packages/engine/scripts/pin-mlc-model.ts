/**
 * Pins an MLC model repository on Hugging Face to a commit and writes the SHA-256 and size of
 * every file WebLLM reads, so the extension can verify each one before WebLLM uses it.
 *
 *   bun scripts/pin-mlc-model.ts mlc-ai/Qwen3-4B-q4f16_1-MLC [commit]
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const repo = process.argv[2];
if (!repo) throw new Error('Usage: bun scripts/pin-mlc-model.ts <repo> [commit]');

const ModelInfo = z.object({
	sha: z.string(),
	siblings: z.array(
		z.object({
			rfilename: z.string(),
			size: z.number(),
			lfs: z.object({ sha256: z.string(), size: z.number() }).optional()
		})
	)
});

const ChatConfig = z.object({ tokenizer_files: z.array(z.string()) });

async function json(url: string): Promise<unknown> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	return response.json();
}

async function hashOf(url: string): Promise<{ sha256: string; size: number; bytes: ArrayBuffer }> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	const bytes = await response.arrayBuffer();
	const digest = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
	return { sha256: digest, size: bytes.byteLength, bytes };
}

const revision = process.argv[3] ?? 'main';
const info = ModelInfo.parse(
	await json(`https://huggingface.co/api/models/${repo}/revision/${revision}?blobs=true`)
);
const base = `https://huggingface.co/${repo}/resolve/${info.sha}/`;

const config = await hashOf(`${base}mlc-chat-config.json`);
const { tokenizer_files: tokenizerFiles } = ChatConfig.parse(
	JSON.parse(new TextDecoder().decode(config.bytes))
);
const tokenizer = tokenizerFiles.includes('tokenizer.json') ? 'tokenizer.json' : tokenizerFiles[0];
if (!tokenizer) throw new Error('mlc-chat-config.json lists no tokenizer');

const wanted = new Set(['tensor-cache.json', tokenizer]);
const files: { path: string; sha256: string; size: number; cache: 'config' | 'model' }[] = [
	{ path: 'mlc-chat-config.json', sha256: config.sha256, size: config.size, cache: 'config' }
];
for (const sibling of info.siblings) {
	const isShard = /^params_shard_\d+\.bin$/.test(sibling.rfilename);
	if (!isShard && !wanted.has(sibling.rfilename)) continue;
	const pinned = sibling.lfs
		? { sha256: sibling.lfs.sha256, size: sibling.lfs.size }
		: await hashOf(`${base}${sibling.rfilename}`);
	files.push({ path: sibling.rfilename, sha256: pinned.sha256, size: pinned.size, cache: 'model' });
}
for (const name of wanted) {
	if (!files.some((file) => file.path === name)) throw new Error(`${repo} has no ${name}`);
}

const output = join(
	import.meta.dir,
	'../src/translation/local-models',
	`${repo.split('/')[1]}.json`
);
await writeFile(output, `${JSON.stringify({ repo, commit: info.sha, files }, null, '\t')}\n`);
console.log(`Pinned ${files.length} files of ${repo}@${info.sha} to ${output}`);
