export type ExecutionProvider = 'webgpu' | 'wasm';

export async function detectExecutionProvider(): Promise<ExecutionProvider> {
	const adapter = await globalThis.navigator?.gpu?.requestAdapter();
	return adapter ? 'webgpu' : 'wasm';
}
