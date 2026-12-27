export const baseline = [
	{ sample: 'openmantra-tojime_no_siora-004', series: 'tojime' },
	{ sample: 'openmantra-tojime_no_siora-007', series: 'tojime' },
	{ sample: 'openmantra-balloon_dream-009', series: 'balloon' },
	{ sample: 'variant-tencho_isoro-020-q12', series: 'tencho' },
	{ sample: 'variant-tojime_no_siora-009-011-strip', series: 'tojime' }
] as const;

export const stages = [
	'queue',
	'lookup',
	'prepare',
	'image',
	'detect',
	'read',
	'translate',
	'clean',
	'save'
] as const;
