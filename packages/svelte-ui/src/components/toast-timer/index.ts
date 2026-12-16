import ToastTimer from './toast-timer.svelte';

export function toastTimer(duration: number) {
	return { icon: ToastTimer, duration, style: `--toast-duration: ${duration}ms;` };
}
