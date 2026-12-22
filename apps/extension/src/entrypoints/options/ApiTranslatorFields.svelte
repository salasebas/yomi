<script lang="ts">
	import {
		API_PROVIDER_NAMES,
		API_PROVIDERS,
		newApiConnection,
		type ApiConnection,
		type ApiProvider
	} from '@yomi/engine';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Input } from '@yomi/svelte-ui/components/input';
	import { onMount } from 'svelte';
	import { watchApiConnection, updateApiConnection } from '@/lib/api-connection';
	import PlatformSelect from './PlatformSelect.svelte';

	const MODEL_EXAMPLES: Record<ApiProvider, string> = {
		gemini: 'gemini-3.8-flash',
		openai: 'gpt-5-mini',
		openrouter: 'google/gemini-3.8-flash',
		ollama: 'qwen3:8b',
		lmstudio: 'qwen/qwen3-8b'
	};

	type Edit = (stored: ApiConnection) => ApiConnection;
	let stored = $state.raw<ApiConnection>();
	let pending = $state.raw<Edit[]>([]);
	let connection = $derived(stored && pending.reduce((value, edit) => edit(value), stored));
	let saveError = $state(false);
	onMount(() => watchApiConnection((value) => (stored = value)));

	async function save(edit: Edit): Promise<void> {
		pending = [...pending, edit];
		saveError = false;
		try {
			stored = await updateApiConnection(edit);
		} catch {
			saveError = true;
		} finally {
			pending = pending.filter((queued) => queued !== edit);
		}
	}

	function setField(
		provider: ApiProvider,
		field: 'model' | 'apiKey' | 'baseUrl',
		value: string
	): void {
		void save((current) =>
			current.provider === provider && field in current ? { ...current, [field]: value } : current
		);
	}

	function setProvider(value: string): void {
		const provider = API_PROVIDERS.find((candidate) => candidate === value);
		if (provider && provider !== connection?.provider) {
			void save((current) =>
				current.provider === provider ? current : newApiConnection(provider)
			);
		}
	}

	const providerOptions = API_PROVIDERS.map((provider) => ({
		value: provider,
		label: API_PROVIDER_NAMES[provider],
		disabled: false
	}));
</script>

{#if connection}
	{@const name = API_PROVIDER_NAMES[connection.provider]}
	<div class="flex flex-col gap-3">
		<div class="grid gap-3 sm:grid-cols-3">
			<Field.Field>
				<Field.Label for="yomi-api-provider">Provider</Field.Label>
				<PlatformSelect
					id="yomi-api-provider"
					options={providerOptions}
					bind:value={() => connection?.provider ?? '', setProvider}
				/>
			</Field.Field>
			<Field.Field>
				<Field.Label for="yomi-api-model">Model</Field.Label>
				<Input
					id="yomi-api-model"
					autocomplete="off"
					spellcheck={false}
					placeholder={`${MODEL_EXAMPLES[connection.provider]}…`}
					value={connection.model}
					oninput={(event) =>
						connection && setField(connection.provider, 'model', event.currentTarget.value)}
				/>
			</Field.Field>
			{#if 'apiKey' in connection}
				{@const current = connection}
				<Field.Field>
					<Field.Label for="yomi-api-key">API key</Field.Label>
					<Input
						id="yomi-api-key"
						type="password"
						autocomplete="off"
						spellcheck={false}
						value={current.apiKey}
						oninput={(event) => setField(current.provider, 'apiKey', event.currentTarget.value)}
					/>
				</Field.Field>
			{:else}
				{@const current = connection}
				<Field.Field>
					<Field.Label for="yomi-api-url">Server address</Field.Label>
					<Input
						id="yomi-api-url"
						type="url"
						autocomplete="off"
						spellcheck={false}
						value={current.baseUrl}
						oninput={(event) => setField(current.provider, 'baseUrl', event.currentTarget.value)}
					/>
				</Field.Field>
			{/if}
		</div>
		{#if saveError}
			<Field.Error>Could not save. Try again.</Field.Error>
		{/if}
		<Field.Description>
			{'apiKey' in connection ? `The key stays on this device and goes only to ${name}. ` : ''}Yomi
			sends {name} the text of the bubbles, never the images.
		</Field.Description>
		{#if connection.provider === 'ollama'}
			<Field.Description>
				Start Ollama with <code>OLLAMA_ORIGINS=chrome-extension://*</code> so it accepts Yomi’s requests.
			</Field.Description>
		{/if}
	</div>
{/if}
