interface Env {
	ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
	async fetch(request: Request, env: Env) {
		const url = new URL(request.url);
		if (!url.pathname.startsWith('/_astro/') || !url.pathname.endsWith('.wasm')) {
			return new Response('Not found', { status: 404 });
		}

		url.pathname += '.gz';
		const asset = await env.ASSETS.fetch(new Request(url, request));
		if (asset.status !== 200) return asset;

		const headers = new Headers(asset.headers);
		headers.set('Content-Type', 'application/wasm');
		headers.set('Content-Encoding', 'gzip');
		const init = { headers, encodeBody: 'manual' };
		return new Response(asset.body, init);
	}
};
