<script lang="ts">
  import { chapterOptions } from '../lib/groves';
  import { ui } from '../lib/settings.svelte';
  import { chapterTargets, DEFAULT_SCOPE, resetChapterTargets, saveScope, scope, setChapterTarget } from '../lib/thesis';
  import { PHASE_LABEL, SEASON_LABEL, type Phase, type Season } from '../lib/time';
  import { aiState, resetAiOverrides, saveAiOverrides } from '../lib/ai/config.svelte';
  import { AI_CONFIG, type AiOverrides, type GridChoice } from '../lib/ai/estimate';
  import ExportPanel from '../lib/ui/ExportPanel.svelte';

  const phases: (Phase | 'auto')[] = ['auto', 'rano', 'den', 'soumrak', 'noc'];
  const seasons: (Season | 'auto')[] = ['auto', 'jaro', 'leto', 'podzim', 'zima'];

  const targets = $derived($chapterTargets ?? []);
  const rows = $derived(chapterOptions(targets).map((o) => ({ ...o, t: targets.find((t) => t.key === o.key)! })));
  const sc = $derived($scope ?? DEFAULT_SCOPE);
  const sumMin = $derived(targets.reduce((a, t) => a + t.min, 0));
  const sumMax = $derived(targets.reduce((a, t) => a + t.max, 0));
  let msg = $state('');

  async function saveTarget(key: string, e: Event) {
    const row = (e.currentTarget as HTMLElement).closest('tr')!;
    const [min, max] = [...row.querySelectorAll('input')].map((i) => Number(i.value));
    try {
      await setChapterTarget(key, min, max);
      msg = 'Cíl kapitoly uložen.';
    } catch (x) {
      msg = x instanceof Error ? x.message : 'Nepodařilo se uložit.';
    }
  }

  // ===== Odhady AI =====
  const GRIDS: { id: GridChoice; label: string }[] = [
    { id: 'provider', label: 'Mix datacenter poskytovatele' },
    { id: 'cz', label: `ČR (${AI_CONFIG.grids.cz.gPerKwh} g/kWh)` },
    { id: 'eu', label: `EU (${AI_CONFIG.grids.eu.gPerKwh} g/kWh)` },
    { id: 'custom', label: 'Vlastní' },
  ];
  const aiCfg = $derived(aiState.cfg);
  const aiGrid = $derived(aiState.overrides.grid ?? 'provider');
  let aiMsg = $state('');

  async function saveAiForm(e: SubmitEvent) {
    e.preventDefault();
    const f = new FormData(e.currentTarget as HTMLFormElement);
    const n = (k: string) => {
      const v = String(f.get(k) ?? '').replace(',', '.').trim();
      return v === '' ? undefined : Number(v);
    };
    const o: AiOverrides = {
      ...aiState.overrides,
      grid: (f.get('grid') as GridChoice) || 'provider',
      customGPerKwh: n('customG'),
      usdCzk: n('usdCzk'),
      subscriptions: { claude: n('subClaude'), gemini: n('subGemini') },
      prices: {
        'claude-opus-5-5': { input: n('pcIn'), cacheRead: n('pcCache'), output: n('pcOut') },
        'gemini-3-1-pro': { input: n('pgIn'), cacheRead: n('pgCache'), output: n('pgOut') },
      },
    };
    if (o.grid === 'custom' && !(o.customGPerKwh !== undefined && o.customGPerKwh >= 0 && o.customGPerKwh <= 2000)) {
      aiMsg = 'Vlastní elektřina: zadej 0 až 2000 g CO₂e/kWh.';
      return;
    }
    // Ceny a kurz musí být kladné, předplatné může být 0 (prázdné pole = výchozí hodnota)
    const positive = [o.usdCzk, ...Object.values(o.prices ?? {}).flatMap((p) => Object.values(p ?? {}))];
    if (positive.some((v) => v !== undefined && !(Number.isFinite(v) && v > 0))) {
      aiMsg = 'Kurz a ceny API musí být kladná čísla. Prázdné pole vrátí výchozí hodnotu.';
      return;
    }
    if (Object.values(o.subscriptions ?? {}).some((v) => v !== undefined && !(Number.isFinite(v) && v >= 0))) {
      aiMsg = 'Předplatné musí být 0 Kč nebo víc.';
      return;
    }
    await saveAiOverrides(o);
    aiMsg = 'Odhady AI uloženy. Přepočítají se i starší záznamy.';
  }

  async function saveScopeForm(e: SubmitEvent) {
    e.preventDefault();
    const f = new FormData(e.currentTarget as HTMLFormElement);
    try {
      await saveScope({ min: Number(f.get('min')), target: Number(f.get('target')), max: Number(f.get('max')) });
      msg = 'Rozsah uložen.';
    } catch (x) {
      msg = x instanceof Error ? x.message : 'Nepodařilo se uložit.';
    }
  }
</script>

<section class="glass">
  <h1>Nastavení</h1>

  <h2>Vzhled</h2>
  <div class="row">
    <span class="label" id="ph">Denní doba</span>
    <div class="seg" role="group" aria-labelledby="ph">
      {#each phases as p (p)}
        <button aria-pressed={ui.phase === p} onclick={() => (ui.phase = p)}>{p === 'auto' ? 'Auto' : PHASE_LABEL[p]}</button>
      {/each}
    </div>
  </div>
  <div class="row">
    <span class="label" id="se">Roční období</span>
    <div class="seg" role="group" aria-labelledby="se">
      {#each seasons as s (s)}
        <button aria-pressed={ui.season === s} onclick={() => (ui.season = s)}>{s === 'auto' ? 'Auto' : SEASON_LABEL[s]}</button>
      {/each}
    </div>
  </div>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.motion} />
    <span>Animace lesa <span class="muted small">(vypnou se i podle nastavení systému)</span></span>
  </label>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.lite} />
    <span>Úsporný vzhled <span class="muted small">(bez rozostření skla, pro slabší zařízení)</span></span>
  </label>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.sound} />
    <span>Zvuky</span>
  </label>

  <h2>Rozsah práce</h2>
  <form class="row scope" onsubmit={saveScopeForm}>
    <label>Minimum <input name="min" type="number" min="1" max="300" value={sc.min} /></label>
    <label>Cíl <input name="target" type="number" min="1" max="300" value={sc.target} /></label>
    <label>Maximum <input name="max" type="number" min="1" max="300" value={sc.max} /></label>
    <button class="btn ghost small-btn" type="submit">Uložit</button>
    <span class="small muted">Stran šablony od Úvodu po Závěr. Z cíle se počítá rozsah v progressu i prognóza.</span>
  </form>

  <h2>Cíle kapitol</h2>
  {#if rows.length}
    <table>
      <thead><tr><th scope="col">Kapitola</th><th scope="col">Min.</th><th scope="col">Max.</th><th scope="col"><span class="sr-only">Akce</span></th></tr></thead>
      <tbody>
        {#each rows as r (r.key)}
          <tr>
            <td><b class="nw">{r.name}</b> <span class="muted small ttl">{r.title}</span>{#if r.t.custom}<span class="small muted"> · upraveno</span>{/if}</td>
            <td><input type="number" min="0" max="100" step="0.5" value={r.t.min} aria-label="{r.name} minimum stran" /></td>
            <td><input type="number" min="0" max="100" step="0.5" value={r.t.max} aria-label="{r.name} maximum stran" /></td>
            <td><button class="btn ghost small-btn" onclick={(e) => saveTarget(r.key, e)}>Uložit</button></td>
          </tr>
        {/each}
      </tbody>
      <tfoot><tr><td class="small muted">Součet</td><td class="small">{sumMin}</td><td class="small">{sumMax}</td><td></td></tr></tfoot>
    </table>
    <button class="btn ghost small-btn reset" onclick={() => resetChapterTargets().then(() => (msg = 'Cíle vráceny na plán z profilu.'))}>Vrátit na plán z profilu</button>
  {:else}
    <p class="small muted">Cíle kapitol se objeví po připojení diplomky. Výchozí plán: Úvod 4–5, kap. 1 13–15, kap. 2 8–10, kap. 3 12–15, kap. 4 10–12, Závěr 2 strany.</p>
  {/if}
  {#if msg}<p class="small" role="status">{msg}</p>{/if}

  <h2>Odhady AI</h2>
  <form class="ai" onsubmit={saveAiForm}>
    <fieldset class="row">
      <legend class="label">Elektřina pro CO₂e</legend>
      {#each GRIDS as g (g.id)}
        <label class="small"><input type="radio" name="grid" value={g.id} checked={aiGrid === g.id} /> {g.label}</label>
      {/each}
      <label class="small">g/kWh <input name="customG" type="number" min="0" max="2000" step="1" value={aiState.overrides.customGPerKwh ?? ''} placeholder="např. 300" /></label>
    </fieldset>
    <div class="row">
      <span class="label">Předplatné Kč / měsíc</span>
      <label class="small">{aiCfg.tools.claude.subscription.label} <input name="subClaude" type="number" min="0" step="0.01" value={aiCfg.tools.claude.subscription.czkPerMonth} /></label>
      <label class="small">{aiCfg.tools.gemini.subscription.label} <input name="subGemini" type="number" min="0" step="0.01" value={aiCfg.tools.gemini.subscription.czkPerMonth} /></label>
      <span class="small muted">{aiCfg.tools.gemini.subscription.note}</span>
    </div>
    <div class="row">
      <span class="label">Kurz USD</span>
      <label class="small"><input name="usdCzk" type="number" min="1" step="0.01" value={aiCfg.fx.usdCzk} /> Kč</label>
      <span class="small muted">ČNB k {new Date(AI_CONFIG.fx.date).toLocaleDateString('cs-CZ')}</span>
    </div>
    <div class="row">
      <span class="label">Ceny API $ / 1 mil. tokenů</span>
      <span class="small">{aiCfg.models['claude-opus-5-5'].label}:</span>
      <label class="small">vstup <input name="pcIn" type="number" min="0" step="0.01" value={aiCfg.models['claude-opus-5-5'].usdPerMTok.input} /></label>
      <label class="small">cache <input name="pcCache" type="number" min="0" step="0.01" value={aiCfg.models['claude-opus-5-5'].usdPerMTok.cacheRead} /></label>
      <label class="small">výstup <input name="pcOut" type="number" min="0" step="0.01" value={aiCfg.models['claude-opus-5-5'].usdPerMTok.output} /></label>
    </div>
    <div class="row">
      <span class="label"></span>
      <span class="small">Gemini 3.1 Pro:</span>
      <label class="small">vstup <input name="pgIn" type="number" min="0" step="0.01" value={aiCfg.models['gemini-3-1-pro'].usdPerMTok.input} /></label>
      <label class="small">cache <input name="pgCache" type="number" min="0" step="0.01" value={aiCfg.models['gemini-3-1-pro'].usdPerMTok.cacheRead} /></label>
      <label class="small">výstup <input name="pgOut" type="number" min="0" step="0.01" value={aiCfg.models['gemini-3-1-pro'].usdPerMTok.output} /></label>
    </div>
    <div class="row">
      <button class="btn ghost small-btn" type="submit">Uložit odhady AI</button>
      <button class="btn ghost small-btn" type="button" onclick={() => resetAiOverrides().then(() => (aiMsg = 'Vráceno na hodnoty z rešerše.'))}>Vrátit výchozí</button>
      <span class="small muted">Zdroje všech čísel jsou na stránce <a href="#/ai">AI</a>.</span>
    </div>
    {#if aiMsg}<p class="small" role="status">{aiMsg}</p>{/if}
  </form>

  <ExportPanel />
</section>

<style>
  h1 {
    margin-bottom: 8px;
  }
  h2 {
    font-size: 1rem;
    margin: 16px 0 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--grid);
  }
  .row .label {
    min-width: 120px;
  }
  .toggle {
    cursor: pointer;
    flex-wrap: nowrap;
  }
  .scope label { display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; }
  .scope input, td input { width: 76px; }
  .small-btn { padding: 7px 12px; font-size: 0.85rem; }
  table { border-collapse: collapse; width: 100%; max-width: 640px; }
  th { text-align: left; font-weight: 500; font-size: 0.76rem; color: var(--ink-3); padding: 4px 6px; }
  td { padding: 5px 6px; border-bottom: 1px solid var(--grid); }
  .reset { margin-top: 10px; }
  .ai fieldset { border: 0; margin: 0; padding: 8px 0; }
  .ai legend { float: left; min-width: 120px; padding: 0; margin-right: 10px; }
  .ai label { display: inline-flex; align-items: center; gap: 6px; }
  .ai input[type='number'] { width: 84px; }
  .nw { white-space: nowrap; }
  @media (max-width: 560px) {
    .ttl { display: none; }
    td input { width: 60px; }
  }
  .toggle input {
    width: 18px;
    height: 18px;
    accent-color: var(--moss-500);
  }
</style>
