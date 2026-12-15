import type { AstroIntegration } from 'astro';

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
