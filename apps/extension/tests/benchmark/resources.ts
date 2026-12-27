import type { CDPSession, Page } from '@playwright/test';
import { execFile } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { send } from './reader';

const exec = promisify(execFile);

async function sample(session: CDPSession) {
	const { processInfo } = await session.send('SystemInfo.getProcessInfo');
	const cpu = new Map(processInfo.map(({ id, cpuTime }) => [id, cpuTime]));
	const { stdout } = await exec('ps', ['-o', 'pid=,rss=', '-p', [...cpu.keys()].join(',')]);
	const resident = new Map<number, number>();
	for (const line of stdout.trim().split('\n')) {
		const [pid, kib] = line.trim().split(/\s+/).map(Number);
		if (!pid || kib === undefined || !Number.isFinite(kib)) throw new Error('Invalid ps sample');
		resident.set(pid, kib / 1024);
	}
	const rssMiB = [...resident.values()].reduce((sum, mib) => sum + mib, 0);
	const gpu = processInfo.find(({ type }) => type.toLowerCase() === 'gpu');
	return { cpu, rssMiB, gpuProcessMiB: gpu ? (resident.get(gpu.id) ?? null) : null };
}

export async function measure<T>(session: CDPSession, run: () => Promise<T>) {
	const start = performance.now();
	const before = await sample(session);
	let peakMiB = before.rssMiB;
	let gpuProcessPeakMiB = before.gpuProcessMiB;
	let last = before;
	let samples = 1;
	let cpuMs = 0;
	async function update() {
		const next = await sample(session);
		for (const [id, seconds] of next.cpu) cpuMs += 1000 * (seconds - (last.cpu.get(id) ?? 0));
		peakMiB = Math.max(peakMiB, next.rssMiB);
		if (next.gpuProcessMiB !== null)
			gpuProcessPeakMiB = Math.max(gpuProcessPeakMiB ?? 0, next.gpuProcessMiB);
		last = next;
		samples++;
	}
	let pending = Promise.resolve();
	const timer = setInterval(() => {
		pending = pending.then(update);
	}, 250);
	let result: T;
	try {
		result = await run();
	} finally {
		clearInterval(timer);
		await pending;
	}
	await update();
	return {
		result,
		cpuMs,
		windowMs: performance.now() - start,
		startMiB: before.rssMiB,
		peakMiB,
		gpuProcessPeakMiB,
		endMiB: last.rssMiB,
		samples
	};
}

const metric = z.number().nonnegative().nullable();
const allocationStats = z.object({
	onnxThreads: metric,
	onnxMiB: metric,
	xgrammarMiB: metric,
	gpuBufferPeakMiB: metric,
	gpuBufferEndMiB: metric,
	deviceLosses: metric
});

export async function idleResources(control: Page, session: CDPSession) {
	const stats = allocationStats.parse(await send(control, { kind: 'resources' }));
	const { result: _result, ...idle } = await measure(session, () => wait(1000));
	return { ...idle, ...stats };
}

export async function pageResources(
	control: Page,
	reader: Page,
	session: CDPSession,
	idleMiB: number,
	keepOpen: boolean
) {
	const stats = allocationStats.parse(await send(control, { kind: 'resources' }));
	if (keepOpen) return stats;
	await reader.goto('about:blank');
	await wait(1000);
	const settled = await sample(session);
	const after = allocationStats.parse(await send(control, { kind: 'resources' }));
	return {
		...stats,
		settledMiB: settled.rssMiB,
		deviceLosses: after.deviceLosses,
		gpuBufferSettledMiB: after.gpuBufferEndMiB,
		retainedMiB: settled.rssMiB - idleMiB
	};
}
