<script lang="ts">
  import { onMount } from 'svelte'
  import { detect, rectify, filters, type Point } from './paper'
  export let image: string
  export let finish: (data: string) => void
  export let retry: () => void
  let canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    pts: Point[] = []
  let width = 1,
    height = 1,
    blur = false,
    active = -1,
    filter = 1,
    preview = '',
    error = '',
    compact = false,
    zoom = ''
  function init() {
    width = canvas.width
    height = canvas.height
    ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const result = detect(ctx)
    pts = result.pts
    blur = result.blur
    zoom = canvas.toDataURL('image/jpeg', 0.7)
  }
  onMount(() => {
    const photo = new Image()
    photo.onload = () => {
      const scale = Math.min(1, 1900 / Math.max(photo.width, photo.height))
      canvas.width = photo.width * scale
      canvas.height = photo.height * scale
      canvas.getContext('2d')!.drawImage(photo, 0, 0, canvas.width, canvas.height)
      init()
    }
    photo.src = image
  })
  function rotate() {
    const tmp = document.createElement('canvas')
    tmp.width = height
    tmp.height = width
    const c = tmp.getContext('2d')!
    c.translate(height, 0)
    c.rotate(Math.PI / 2)
    c.drawImage(canvas, 0, 0)
    canvas.width = height
    canvas.height = width
    ctx.drawImage(tmp, 0, 0)
    init()
  }
  function move(e: PointerEvent) {
    if (active < 0) return
    const r = canvas.getBoundingClientRect()
    pts[active] = {
      x: Math.max(0, Math.min(width, (width * (e.clientX - r.left)) / r.width)),
      y: Math.max(0, Math.min(height, (height * (e.clientY - r.top)) / r.height)),
    }
  }
  function render() {
    try {
      preview = rectify(ctx, pts, filter, compact ? 0.64 : 0.91)
      error = ''
    } catch (e) {
      error = String(e)
    }
  }
</script>

<div class="paper">
  <div class="row spread">
    <h2>{preview ? 'Review page' : 'Fit the corners'}</h2>
    <button on:click={() => finish('')}>Cancel</button>
  </div>
  <div class="sheet" hidden={!!preview}>
    <canvas bind:this={canvas}></canvas>
    <svg viewBox="0 0 {width} {height}" aria-hidden="true">
      <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />
    </svg>
    {#each pts as p, i}
      <button
        class="corner"
        aria-label="Corner {i + 1}"
        style:left={`${(100 * p.x) / width}%`}
        style:top={`${(100 * p.y) / height}%`}
        on:pointerdown={(e) => {
          active = i
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        on:pointermove={move}
        on:lostpointercapture={() => (active = -1)}
      ></button>
    {/each}
    {#if active >= 0}<div
        class="zoom"
        style:background-image={`url(${zoom})`}
        style:background-position={`${(100 * pts[active].x) / width}% ${(100 * pts[active].y) / height}%`}
      ></div>{/if}
  </div>
  {#if preview}<img src={preview} alt="Corrected document" />{:else}<small>
      {blur ? 'Check for blur. ' : ''}Drag the four handles to the paper edges.
    </small>{/if}
  {#if error}<p>{error}</p>{/if}
  <div class="row">
    <select
      aria-label="Paper filter"
      value={filter}
      on:change={(e) => {
        filter = +e.currentTarget.value
        if (preview) render()
      }}
    >
      {#each filters as name, i}<option value={i}>{name}</option>{/each}
    </select>
    <button
      on:click={() => {
        compact = !compact
        if (preview) render()
      }}
    >
      {compact ? 'Compact' : 'High quality'}
    </button>
  </div>
  <div class="row">
    <button on:click={retry}>Retake</button>
    {#if preview}<button on:click={() => (preview = '')}>Adjust</button><button
        class="primary grow"
        on:click={() => finish(preview)}
      >
        Save page
      </button>
    {:else}<button disabled={!pts.length} on:click={rotate}>Rotate</button><button
        class="primary grow"
        disabled={!pts.length}
        on:click={render}
      >
        Preview
      </button>{/if}
  </div>
</div>

<style>
  .paper {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: var(--bg);
    display: flex;
    flex-direction: column;
    gap: 15px;
    padding: 18px;
    overflow: auto;
  }
  .sheet {
    position: relative;
    align-self: center;
    margin: 10px auto;
    max-width: 95%;
  }
  canvas,
  img {
    display: block;
    max-width: 100%;
    max-height: 52vh;
    margin: auto;
    object-fit: contain;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    fill: #39d7ad21;
    stroke: #13eebb;
    stroke-width: 6;
  }
  .corner,
  .corner:active:not(:disabled) {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 40px;
    height: 40px;
    border: 8px solid #0003;
    border-radius: 50%;
    background: #4dffc6;
    touch-action: none;
  }
  .zoom {
    position: fixed;
    top: 10px;
    left: 40%;
    width: 90px;
    height: 90px;
    border: 3px solid white;
    border-radius: 50%;
    pointer-events: none;
  }
</style>
