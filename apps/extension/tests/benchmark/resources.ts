import type { CDPSession } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

async function sample(session: CDPSession) {
	const { processInfo } = await session.send('SystemInfo.getProcessInfo');
	const cpu = new Map(processInfo.map(({ id, cpuTime }) => [id, cpuTime]));
	const { stdout } = await exec('ps', ['-o', 'rss=', '-p', [...cpu.keys()].join(',')]);
	const rssMiB =
		stdout
			.trim()
			.split(/\s+/)
			.reduce((sum, kib) => sum + Number(kib), 0) / 1024;
	return { cpu, rssMiB };
}

export async function measure<T>(session: CDPSession, run: () => Promise<T>) {
	const start = performance.now();
	const before = await sample(session);
	let peakMiB = before.rssMiB;
	let last = before;
	let samples = 1;
	let cpuMs = 0;
	async function update() {
		const next = await sample(session);
		for (const [id, seconds] of next.cpu) cpuMs += 1000 * (seconds - (last.cpu.get(id) ?? 0));
		peakMiB = Math.max(peakMiB, next.rssMiB);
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
		endMiB: last.rssMiB,
		samples
	};
}
