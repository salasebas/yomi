<script lang="ts">
	import { detectExecutionProvider } from '@yomi/engine';
</script>

<main>
	<h1>Yomi</h1>
	{#await detectExecutionProvider() then provider}
		<p>Inference backend: {provider}</p>
	{/await}
</main>
