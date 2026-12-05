let handleStorage: ((event: StorageEvent) => void) | undefined;

if (typeof window !== 'undefined') {
	window.addEventListener('storage', (event) => handleStorage?.(event));
}

export function handleModeStorageEvents(handler: (event: StorageEvent) => void): () => void {
	handleStorage = handler;
	return () => {
		if (handleStorage === handler) handleStorage = undefined;
	};
}
