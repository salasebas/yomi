import { env } from 'onnxruntime-web/webgpu';

const MiB = 1024 ** 2;
let onnx: WeakRef<WebAssembly.Memory> | undefined;
let grammar: WeakRef<WebAssembly.Memory> | undefined;

function observe(
	result: WebAssembly.Instance | WebAssembly.WebAssemblyInstantiatedSource,
	imports?: WebAssembly.Imports
) {
	const instance = result instanceof WebAssembly.Instance ? result : result.instance;
	// ONNX Runtime 1.31.1 imports shared memory as a.a. xgrammar 0.1.27 exports memory S and table V.
	const shared = imports?.a?.a;
	if (shared instanceof WebAssembly.Memory && shared.buffer instanceof SharedArrayBuffer)
		onnx = new WeakRef(shared);
	const memory = instance.exports.S;
	if (memory instanceof WebAssembly.Memory && instance.exports.V instanceof WebAssembly.Table)
		grammar = new WeakRef(memory);
}

WebAssembly.instantiate = new Proxy(WebAssembly.instantiate, {
	async apply(target, receiver, args: [BufferSource | WebAssembly.Module, WebAssembly.Imports?]) {
		const result: WebAssembly.Instance | WebAssembly.WebAssemblyInstantiatedSource =
			await Reflect.apply(target, receiver, args);
		observe(result, args[1]);
		return result;
	}
});
const streaming = WebAssembly.instantiateStreaming;
WebAssembly.instantiateStreaming = async (...args) => {
	const result = await streaming(...args);
	observe(result, args[1]);
	return result;
};

let live = 0;
let peak = 0;
let devices = 0;
let losses = 0;
const pending = new FinalizationRegistry<number>((size) => {
	live -= size;
});

if (typeof GPUAdapter !== 'undefined') {
	const request = GPUAdapter.prototype.requestDevice;
	GPUAdapter.prototype.requestDevice = async function (descriptor) {
		const device = await request.call(this, descriptor);
		devices++;
		void device.lost.then(({ reason }) => {
			if (reason !== 'destroyed') losses++;
		});
		return device;
	};
	const create = GPUDevice.prototype.createBuffer;
	GPUDevice.prototype.createBuffer = function (descriptor) {
		const buffer = create.call(this, descriptor);
		pending.register(buffer, buffer.size, buffer);
		live += buffer.size;
		peak = Math.max(peak, live);
		return buffer;
	};
	const destroy = GPUBuffer.prototype.destroy;
	GPUBuffer.prototype.destroy = function () {
		if (pending.unregister(this)) live -= this.size;
		destroy.call(this);
	};
}

export function beginAllocations() {
	peak = live;
}

export function allocations() {
	const ort = onnx?.deref();
	const xgrammar = grammar?.deref();
	return {
		onnxThreads: env.wasm.numThreads ?? null,
		onnxMiB: ort ? ort.buffer.byteLength / MiB : null,
		xgrammarMiB: xgrammar ? xgrammar.buffer.byteLength / MiB : null,
		gpuBufferPeakMiB: devices ? peak / MiB : null,
		gpuBufferEndMiB: devices ? live / MiB : null,
		deviceLosses: devices ? losses : null
	};
}
