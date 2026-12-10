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
	import { loadApiConnection, saveApiConnection } from '../api-connection';
	import PlatformSelect from './PlatformSelect.svelte';

	const MODEL_EXAMPLES: Record<ApiProvider, string> = {
		gemini: 'gemini-3.8-flash',
		openai: 'gpt-5-mini',
		openrouter: 'google/gemini-3.8-flash',
		ollama: 'qwen3:8b',
		lmstudio: 'qwen/qwen3-8b'
	};

	let connection = $state<ApiConnection>();
	let saveError = $state(false);
	void loadApiConnection().then((stored) => (connection = stored));

	function save(next: ApiConnection): void {
		connection = next;
		saveError = false;
		saveApiConnection(next).catch(() => (saveError = true));
	}

	function setProvider(value: string): void {
		const provider = API_PROVIDERS.find((candidate) => candidate === value);
		if (provider && provider !== connection?.provider) save(newApiConnection(provider));
	}

	const providerOptions = API_PROVIDERS.map((provider) => ({
		value: provider,
		label: API_PROVIDER_NAMES[provider],
		disabled: false
	}));
</script>

{#if connection}
	{@const name = API_PROVIDER_NAMES[connection.provider]}
	<Field.Field>
		<Field.Label for="yomi-api-provider">Provider</Field.Label>
		<PlatformSelect
			id="yomi-api-provider"
			options={providerOptions}
			bind:value={() => connection?.provider ?? '', setProvider}
		/>
		<Field.Description>
			Sends the text of each page's bubbles to {name}, never the images.
		</Field.Description>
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
				oninput={(event) => save({ ...current, apiKey: event.currentTarget.value })}
			/>
			<Field.Description>Stays on this device and goes only to {name}.</Field.Description>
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
				oninput={(event) => save({ ...current, baseUrl: event.currentTarget.value })}
			/>
			{#if current.provider === 'ollama'}
				<Field.Description>
					Start Ollama with <code>OLLAMA_ORIGINS=chrome-extension://*</code> so it accepts Yomi's requests.
				</Field.Description>
			{/if}
		</Field.Field>
	{/if}

	<Field.Field>
		<Field.Label for="yomi-api-model">Model</Field.Label>
		<Input
			id="yomi-api-model"
			autocomplete="off"
			spellcheck={false}
			placeholder={`${MODEL_EXAMPLES[connection.provider]}…`}
			value={connection.model}
			oninput={(event) => connection && save({ ...connection, model: event.currentTarget.value })}
		/>
		{#if saveError}
			<Field.Error>Could not save. Try again.</Field.Error>
		{/if}
	</Field.Field>
{/if}
