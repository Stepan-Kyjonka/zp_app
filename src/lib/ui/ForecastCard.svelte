<script lang="ts">
  /** Prognóza k termínu, odpočet a kořeny (hodiny a dny práce). */
  import { parseDay } from '../missions/logic';
  import { overview } from '../overview.svelte';
  import { durationText } from '../session/timer';
  import { fmt, fmtDate, plural } from '../time';

  const f = $derived(overview.forecast);
  const r = $derived(overview.roots);
  const ICON = { stihas: '✓', tesne: '◐', skluz: '◷', 'malo-dat': '…', hotovo: '★' } as const;
  const LABEL = { stihas: 'Stíháš', tesne: 'Těsně', skluz: 'Skluz', 'malo-dat': 'Sbírám data', hotovo: 'Rozsah hotový' } as const;
</script>

<div class="label" id="f-title">Prognóza k {fmtDate.format(parseDay(overview.deadline))}</div>
<div class="state {f.state}">
  <span class="ic" aria-hidden="true">{ICON[f.state]}</span>
  <span>{LABEL[f.state]}</span>
</div>
<p class="txt">{f.text}</p>
{#if f.hint}<p class="small muted">{f.hint}</p>{/if}
<ul class="facts small">
  <li><span>Do termínu</span><b>{f.daysLeft} {plural(f.daysLeft, 'den', 'dny', 'dní')}</b></li>
  <li><span>Zbývá napsat</span><b>{fmt.format(Math.round(f.remainingPages * 10) / 10)} {plural(Math.round(f.remainingPages), 'strana', 'strany', 'stran')}</b></li>
  {#if f.pace > 0}
    <li><span>Tempo</span><b>{fmt.format(Math.round(f.pace * 10) / 10)} str. / pracovní den</b></li>
    <li><span>Tvůj rytmus</span><b>{fmt.format(Math.round(f.workRatio * 7 * 10) / 10)} dne v týdnu</b></li>
  {/if}
  {#if f.finishAt && f.state !== 'hotovo'}<li><span>Rozsah hotový asi</span><b>{fmtDate.format(new Date(f.finishAt))}</b></li>{/if}
</ul>
<div class="roots" aria-label="Kořeny">
  <span class="label">Kořeny</span>
  <span><b>{durationText(r.minutes)}</b> práce</span>
  <span><b>{r.days}</b> {plural(r.days, 'den', 'dny', 'dní')}</span>
  <span><b>{r.rings}</b> {plural(r.rings, 'letokruh', 'letokruhy', 'letokruhů')}</span>
</div>

<style>
  .state { display: flex; align-items: center; gap: 8px; font-size: 1.5rem; font-weight: 600; margin-top: 4px; }
  .ic {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    font-size: 1rem;
    color: #14201a;
    background: var(--track);
  }
  .stihas .ic, .hotovo .ic { background: var(--st-good); color: #fff; }
  .tesne .ic { background: var(--st-warn); }
  .skluz .ic { background: var(--st-serious); }
  .txt { margin: 6px 0 2px; font-weight: 500; }
  p { margin: 4px 0; }
  .facts { list-style: none; padding: 0; margin: 10px 0; display: grid; gap: 3px; }
  .facts li { display: flex; justify-content: space-between; gap: 10px; }
  .facts b { font-variant-numeric: tabular-nums; text-align: right; }
  .roots {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    align-items: baseline;
    padding-top: 10px;
    border-top: 1px solid var(--grid);
    font-size: 0.88rem;
  }
  .roots .label { width: 100%; }
</style>
