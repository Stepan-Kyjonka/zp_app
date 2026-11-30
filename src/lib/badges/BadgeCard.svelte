<script lang="ts">
  /** Sbírka odznaků: získané barevně s datem, ostatní šedě s podmínkou. */
  import { fmtDate } from '../time';
  import BadgeIcon from './BadgeIcon.svelte';
  import { BADGE_XP } from './logic';
  import { badges } from './state.svelte';

  const TIER: Record<string, string> = { bronz: 'bronz', stribro: 'stříbro', zlato: 'zlato' };
</script>

<div class="label" id="b-title">Odznaky · {badges.count} z {badges.list.length}</div>
<ul class="badges" aria-labelledby="b-title">
  {#each badges.list as b (b.id)}
    <li class:earned={b.earned} title="{b.name}: {b.how}">
      <BadgeIcon id={b.id} tier={b.tier} earned={b.earned} />
      <span class="name small">{b.name}</span>
      <span class="how">
        {#if b.earned}
          {b.at ? fmtDate.format(b.at) : 'získáno'}
        {:else}
          {b.how}
        {/if}
      </span>
      <span class="sr-only">{b.earned ? 'získáno' : 'zatím ne'}, {TIER[b.tier]}</span>
    </li>
  {/each}
</ul>
<p class="small muted">Za každý odznak +{BADGE_XP} XP. Jednou získaný odznak zůstává.</p>

<style>
  .badges {
    list-style: none;
    padding: 0;
    margin: 10px 0 4px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 10px 8px;
  }
  li { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 3px; }
  .name { font-weight: 600; line-height: 1.2; }
  li:not(.earned) .name { color: var(--ink-3); }
  .how { font-size: 0.7rem; color: var(--ink-3); line-height: 1.25; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
