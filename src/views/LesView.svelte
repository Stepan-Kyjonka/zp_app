<script lang="ts">
  /** Domovská obrazovka: celkový progress a háje. Data doplní další kroky MVP. */
</script>

<div class="grid">
  <article class="glass progress" aria-labelledby="p-title">
    <div class="label" id="p-title">Celkový progress k odevzdání</div>
    <div class="hero">0 %</div>
    <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Progress 0 procent">
      <i style="width:0%"></i>
    </div>
    <p class="small muted">Připoj svou diplomku a les začne růst podle skutečného textu.</p>
    <button class="btn" disabled title="Připravuje se">Připojit diplomku (.docx)</button>
  </article>
  <article class="glass">
    <div class="label">Vítej v lese</div>
    <p>
      Každé sezení zasadí strom, každá kapitola je háj a uprostřed roste Yggdrasil. Data zůstávají jen v tomhle
      prohlížeči.
    </p>
  </article>
</div>

<style>
  .grid {
    display: grid;
    gap: 14px;
    grid-template-columns: 5fr 7fr;
  }
  @media (max-width: 860px) {
    .grid {
      grid-template-columns: 1fr;
    }
  }
  .hero {
    font-size: 3.4rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1;
    margin: 6px 0 10px;
  }
  .progress p {
    margin: 12px 0;
  }
</style>
