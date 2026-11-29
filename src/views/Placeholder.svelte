<script lang="ts">
  import { ROUTES, type Route } from '../lib/router.svelte';
  let { route }: { route: Route } = $props();
  const label = $derived(ROUTES.find((r) => r.id === route)?.label ?? '');
</script>

<section class="glass">
  <h1>{label}</h1>
  <p class="muted">Tahle část se právě staví. Les už roste nahoře.</p>
</section>
