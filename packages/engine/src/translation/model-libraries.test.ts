import { expect, test } from 'bun:test';
import { modelLibraryPath, QWEN3_4B_LIBRARY } from './model-libraries';

test('a library with other bytes under the same file name is served at another path', () => {
	const rebuilt = { ...QWEN3_4B_LIBRARY, sha256: '0'.repeat(64) };

	expect(modelLibraryPath(rebuilt)).not.toBe(modelLibraryPath(QWEN3_4B_LIBRARY));
});
