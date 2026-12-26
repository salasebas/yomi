interface LocalPage {
	readonly id: string;
	readonly title: string;
	readonly width: number;
	readonly height: number;
	readonly color: boolean;
}

const manifests = import.meta.glob<readonly LocalPage[]>('/private-pages/index.json', {
	eager: true,
	import: 'default'
});

export const localPages = Object.values(manifests)
	.flat()
	.map((page) => ({
		...page,
		src: `/private-pages/${page.id}.jpg`
	}));
