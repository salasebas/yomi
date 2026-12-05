import * as ort from 'onnxruntime-web/webgpu';
import type { ExecutionProvider } from './gpu';

export { ort };

/**
 * Where the app serves ONNX Runtime's WASM build: its `ort-wasm-simd-threaded.asyncify.mjs` and
 * `.wasm` files. Call it before the first session. With the files served on their own, the
 * runtime starts its worker threads from them, which a bundled copy cannot do.
 */
export function useOnnxRuntimeFiles(files: { readonly mjs: string; readonly wasm: string }): void {
	ort.env.wasm.wasmPaths = { mjs: files.mjs, wasm: files.wasm };
}

/**
 * Creates a session on `provider`. On WebGPU, operators the WebGPU backend lacks fall back to WASM
 * inside the same session.
 */
export function createSession(
	model: ArrayBuffer,
	provider: ExecutionProvider
): Promise<ort.InferenceSession> {
	return ort.InferenceSession.create(new Uint8Array(model), {
		executionProviders: provider === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
		graphOptimizationLevel: 'all'
	});
}
