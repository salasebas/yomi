import '@yomi/svelte-ui/mode-toggle/storage-events';
import { ModeWatcher } from 'mode-watcher';
import { putGlossaryTerms } from '@yomi/engine';
import { TermForm } from '@yomi/reader';
import { mount } from 'svelte';
import { TermFormData } from '@/lib/messages';
import '@/lib/styles.css';

mount(ModeWatcher, { target: document.body, props: { synchronousModeChanges: true } });

const params = new URLSearchParams(location.hash.slice(1));
const id = params.get('id');
const tab = Number(params.get('tab'));
if (!id || !Number.isInteger(tab) || tab <= 0) throw new Error('Missing reader tab');
const reader = browser.tabs.connect(tab, { name: id });
reader.onDisconnect.addListener(() => window.close());
reader.onMessage.addListener((message) => {
	const { page, site } = TermFormData.parse(message);
	mount(TermForm, {
		target: document.body,
		props: {
			page,
			site,
			onSave: async (term) => {
				await putGlossaryTerms([term]);
				reader.postMessage('saved');
			},
			onCancel: () => window.close()
		}
	});
});
