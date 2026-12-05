export type ExecutionProvider = 'webgpu' | 'wasm';

let detected: Promise<ExecutionProvider> | undefined;

export function detectExecutionProvider(): Promise<ExecutionProvider> {
	detected ??= (async () => {
		const adapter = await globalThis.navigator?.gpu?.requestAdapter().catch(() => null);
		return adapter ? 'webgpu' : 'wasm';
	})();
	return detected;
}
