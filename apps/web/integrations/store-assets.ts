import type { AstroIntegration } from 'astro';

/**
 * Serves the Chrome Web Store promo tile at `/store/promo-tile` in dev only, where
 * `apps/extension/tests/store-assets.spec.ts` captures it. The built site leaves it out.
 */
export function storeAssets(): AstroIntegration {
	return {
		name: 'yomi:store-assets',
		hooks: {
			'astro:config:setup': ({ command, injectRoute }) => {
				if (command !== 'dev') return;
				injectRoute({
					pattern: '/store/promo-tile',
					entrypoint: new URL('../src/store/PromoTile.astro', import.meta.url)
				});
			}
		}
	};
}
