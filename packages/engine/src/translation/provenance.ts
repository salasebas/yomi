import type { ApiProvider } from './api-connection';

export interface NanoFallback {
	readonly reason: 'availability-timeout' | 'unavailable' | 'timeout' | 'rejected' | 'failed';
	readonly elapsedMs: number;
}

export type TranslationProvenance =
	| { readonly actual: 'none' }
	| { readonly actual: 'nano' | 'local'; readonly elapsedMs: number }
	| { readonly actual: 'api'; readonly provider: ApiProvider; readonly elapsedMs: number }
	| { readonly actual: 'chrome'; readonly elapsedMs: number; readonly fallback?: NanoFallback };
