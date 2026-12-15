import { shader } from './shader.js';
import { AMOEBA, DICTYOSTELIUM, STENTOR, VORTICELLA, TARDIGRADE, TARDIGRADE_INCUBATION, usesLamp, CELL_LIMIT, FOOD_LIMIT, ENGULF_TIME, DIGEST_TIME, createCulture } from './culture.js';
import { createMicroscope } from './microscope.js';

const canvas = document.querySelector('canvas');
const message = document.querySelector('#message');
const controls = document.querySelector('footer');
const pauseButton = document.querySelector('#pause');
const viewButton = document.querySelector('#view');
const query = new URLSearchParams(location.search);
const requestedSeed = Number(query.get('seed') ?? 27);
const seed = Number.isFinite(requestedSeed) ? Math.abs(Math.trunc(requestedSeed)) % 10000 : 27;
const dishes = new Map([[AMOEBA, createCulture(seed)]]);
let culture = dishes.get(AMOEBA);
const speed = document.querySelector('#speed');
const feedButton = document.querySelector('#feed');
const seedButton = document.querySelector('#seed');
const organism = document.querySelector('#organism');
const lampButton = document.querySelector('#lamp');
const disturbButton = document.querySelector('#disturb');
let lampOn = true;
const instructions = document.querySelector('#instructions');
const readout = document.querySelector('#readout');
const stepSeconds = 1 / 60;

let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
let needsFrame = true;
let animationId;
let failed = false;

function setPaused(value) {
  paused = value;
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  needsFrame = true;
}

function setCleanView(value) {
  document.body.classList.toggle('clean', value);
  viewButton.textContent = value ? 'Show controls' : 'Clean view';
}

function showError(error) {
  failed = true;
  cancelAnimationFrame(animationId);
  controls.hidden = true;
  canvas.tabIndex = -1;
  message.hidden = false;
  message.textContent = error.message;
  console.error(error);
}

async function start() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU is unavailable. Open this study in a desktop browser with WebGPU enabled.');
  const device = await adapter.requestDevice();
  device.lost.then(() => showError(new Error('The WebGPU device was lost. Reload to restart the study.')));

  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('This browser could not create a WebGPU canvas.');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: shader });
  const errors = (await module.getCompilationInfo()).messages.filter(({ type }) => type === 'error');
  if (errors.length) throw new Error(errors.map(({ lineNum, message }) => `Shader line ${lineNum}: ${message}`).join('\n'));

  const frameData = new Float32Array(8);
  const instanceStride = 12;
  const instanceData = new Float32Array((CELL_LIMIT + FOOD_LIMIT) * instanceStride);
  const instances = device.createBuffer({ size: instanceData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const buffer = device.createBuffer({ size: frameData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const bindGroup = device.createBindGroup({
    layout,
    entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: { buffer: instances } }],
  });

  const background = await device.createRenderPipelineAsync({
    layout: pipelineLayout,
    vertex: { module, entryPoint: 'fieldVertex' },
    fragment: { module, entryPoint: 'fieldFragment', targets: [{ format }] },
  });
  function createSpecimenPipeline(vertex, fragment) {
    return device.createRenderPipelineAsync({
    layout: pipelineLayout,
    vertex: { module, entryPoint: vertex },
    fragment: {
      module,
      entryPoint: fragment,
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        },
      }],
    },
      primitive: { topology: 'triangle-strip' },
    });
  }
  const [amoeba, nutrient] = await Promise.all([
    createSpecimenPipeline('cellVertex', 'cellFragment'),
    createSpecimenPipeline('foodVertex', 'foodFragment'),
  ]);

  if (failed) return;
  setPaused(paused);
  setCleanView(query.has('clean'));
  controls.hidden = false;
  message.hidden = true;
  pauseButton.addEventListener('click', () => setPaused(!paused));
  viewButton.addEventListener('click', () => setCleanView(!document.body.classList.contains('clean')));
  window.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.key.toLowerCase() === 'h') setCleanView(!document.body.classList.contains('clean'));
    if (event.key === 'Escape') setCleanView(false);
  });

  let tool = 'feed';
  const baseInstructions = 'Drag to pan. Scroll or pinch to zoom. With the dish focused, use Enter to apply the tool at the center.';
  function selectTool(next) {
    tool = next;
    feedButton.setAttribute('aria-pressed', String(tool === 'feed'));
    seedButton.setAttribute('aria-pressed', String(tool === 'seed'));
    disturbButton.setAttribute('aria-pressed', String(tool === 'disturb'));
    instructions.textContent = (tool === 'feed' ? (Number(organism.value) === TARDIGRADE ? 'Click or tap to add algae. ' : 'Click or tap to feed. ') : tool === 'disturb' ? 'Click or tap near a cell to disturb it. ' : `Click or tap to place ${organism.selectedOptions[0].textContent}. `) + baseInstructions;
  }
  function place(x, y) {
    if (Math.hypot(x, y) > 0.875) return;
    if (tool === 'feed') culture.addFood(x, y);
    else if (tool === 'disturb') culture.disturb(x, y);
    else culture.addCell(x, y);
    needsFrame = true;
  }
  const { camera, zoomToward, fit } = createMicroscope(canvas, () => { needsFrame = true; }, place);
  feedButton.addEventListener('click', () => selectTool('feed'));
  seedButton.addEventListener('click', () => selectTool('seed'));
  disturbButton.addEventListener('click', () => selectTool('disturb'));
  organism.addEventListener('change', () => {
    const kind = Number(organism.value);
    if (!dishes.has(kind)) dishes.set(kind, createCulture(seed, kind));
    culture = dishes.get(kind);
    culture.illuminated = lampOn;
    accumulator = 0;
    lampButton.hidden = !usesLamp(kind);
    disturbButton.hidden = kind !== STENTOR && kind !== VORTICELLA;
    camera.maxZoom = [12,16,24,10,16,24,32,24,32,24,8,12,16,14][kind];
    selectTool('feed');
    fit();
  });
  lampButton.addEventListener('click', () => {
    lampOn = !lampOn;
    culture.illuminated = lampOn;
    lampButton.setAttribute('aria-pressed', String(lampOn));
    needsFrame = true;
  });
  document.querySelector('#zoom-in').addEventListener('click', () => {
    let specimen;
    let nearest = Infinity;
    if (camera.zoom === 1) {
      for (const cell of culture.cells) {
        const distance = Math.hypot(cell.x - camera.x, cell.y - camera.y);
        if (cell.fade > 0 && distance < nearest) {
          specimen = cell;
          nearest = distance;
        }
      }
    }
    zoomToward(1.5, specimen);
  });
  document.querySelector('#zoom-out').addEventListener('click', () => zoomToward(1 / 1.5));
  document.querySelector('#fit').addEventListener('click', fit);

  let accumulator = 0;
  let previousTime;
  const profile = query.has('profile');
  let sampleStart;
  let samplePrevious;
  let sampleCount = 0;
  const intervals = [];
  if (profile) window.studyProfile = { state: 'sampling', adapter: adapter.info.description || adapter.info.device };

  function updateProfile(now, resized) {
    if (!profile || sampleCount < 60 || window.studyProfile.state === 'complete') return;
    if (paused || document.hidden || resized) {
      intervals.length = 0;
      sampleStart = undefined;
      samplePrevious = undefined;
      return;
    }
    sampleStart ??= now;
    if (samplePrevious !== undefined) intervals.push(now - samplePrevious);
    samplePrevious = now;
    if (now - sampleStart < 30000) return;

    const sorted = intervals.toSorted((a, b) => a - b);
    Object.assign(window.studyProfile, {
      state: 'complete',
      resolution: [canvas.width, canvas.height],
      seconds: (now - sampleStart) / 1000,
      frames: intervals.length,
      fps: intervals.length * 1000 / (now - sampleStart),
      medianMs: sorted[Math.floor(sorted.length * 0.5)],
      p95Ms: sorted[Math.floor(sorted.length * 0.95)],
      over25Ms: intervals.filter((interval) => interval > 25).length,
    });
  }

  function frame(now) {
    if (failed) return;
    const density = Math.min(devicePixelRatio, 2, 1920 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const width = Math.max(1, Math.round(canvas.clientWidth * density));
    const height = Math.max(1, Math.round(canvas.clientHeight * density));
    const resized = canvas.width !== width || canvas.height !== height;
    if (resized) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!paused && !document.hidden && previousTime !== undefined) {
      accumulator += Math.min((now - previousTime) / 1000, 0.05) * Number(speed.value);
      while (accumulator >= stepSeconds) {
        culture.step(stepSeconds);
        accumulator -= stepSeconds;
      }
    }
    previousTime = now;

    if (!paused || needsFrame || resized) {
      const waterBearDish = Number(organism.value) === TARDIGRADE;
      const population = waterBearDish ? culture.cells.filter((cell) => cell.eggAge === undefined).length : culture.cells.length;
      const summary = [
        waterBearDish ? `${population} ${population === 1 ? 'water bear' : 'water bears'}`
                      : `${population} ${population === 1 ? 'cell' : 'cells'}`,
        waterBearDish ? `${culture.clutches} ${culture.clutches === 1 ? 'clutch' : 'clutches'} laid · ${culture.hatches} hatched`
                      : `${culture.divisions} ${culture.divisions === 1 ? 'division' : 'divisions'}`,
        `${Math.floor(culture.time)} s`,
        `${Number(camera.zoom.toFixed(1))}×`,
      ].join(' · ');
      if (readout.textContent !== summary) readout.textContent = summary;
      frameData.set([width, height, culture.time, seed, camera.x, camera.y, camera.zoom, waterBearDish ? 2 : Number(!usesLamp(Number(organism.value)) || lampOn)]);
      let offset = 0;
      for (const cell of culture.cells) {
        const meal = cell.meal;
        const amoeboid = cell.kind === AMOEBA || cell.kind === DICTYOSTELIUM;
        const attached = cell.kind === STENTOR || cell.kind === VORTICELLA;
        const capture = meal ? Math.min(1, meal.age / ENGULF_TIME) : 0;
        const digestion = meal ? Math.max(0, (meal.age - ENGULF_TIME) / DIGEST_TIME) : 0;
        instanceData.set([
          cell.x, cell.y, cell.size, cell.phase,
          cell.heading, cell.kind === TARDIGRADE ? (cell.molt ?? 0) / 2.4 : cell.split, cell.fade, cell.extension,
          meal?.x ?? (attached ? cell.contraction : cell.extension),
          amoeboid ? (meal?.y ?? 0) : cell.kind,
          cell.eggAge !== undefined ? 1 + cell.eggAge / TARDIGRADE_INCUBATION : meal ? capture + digestion + 0.001 : Number(cell.settling > 0),
          cell.kind === TARDIGRADE ? cell.stride : cell.stream,
        ], offset);
        offset += instanceStride;
      }
      for (const particle of culture.food) {
        instanceData.set([particle.x, particle.y, particle.size, particle.phase, 0, 0, 0, 0], offset);
        offset += instanceStride;
      }
      if (offset > 0) device.queue.writeBuffer(instances, 0, instanceData, 0, offset);
      device.queue.writeBuffer(buffer, 0, frameData);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(background);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.setPipeline(nutrient);
      pass.draw(4, culture.food.length, 0, culture.cells.length);
      pass.setPipeline(amoeba);
      pass.draw(4, culture.cells.length);
      pass.end();
      device.queue.submit([encoder.finish()]);
      needsFrame = false;
    }

    sampleCount++;
    updateProfile(now, resized);
    animationId = requestAnimationFrame(frame);
  }
  animationId = requestAnimationFrame(frame);
}

start().catch(showError);
