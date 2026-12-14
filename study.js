import { shader } from './shader.js';
import { CELL_LIMIT, FOOD_LIMIT, createCulture } from './culture.js';
import { createMicroscope } from './microscope.js';

const canvas = document.querySelector('canvas');
const message = document.querySelector('#message');
const controls = document.querySelector('footer');
const pauseButton = document.querySelector('#pause');
const viewButton = document.querySelector('#view');
const query = new URLSearchParams(location.search);
const requestedSeed = Number(query.get('seed') ?? 27);
const seed = Number.isFinite(requestedSeed) ? Math.abs(Math.trunc(requestedSeed)) % 10000 : 27;
const culture = createCulture(seed);
const speed = document.querySelector('#speed');
const feedButton = document.querySelector('#feed');
const seedButton = document.querySelector('#seed');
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
  const instanceData = new Float32Array((CELL_LIMIT + FOOD_LIMIT) * 8);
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
    instructions.textContent = (tool === 'feed' ? 'Click or tap to feed. ' : 'Click or tap to place a starter cell. ') + baseInstructions;
  }
  function place(x, y) {
    if (Math.hypot(x, y) > 0.875) return;
    if (tool === 'feed') culture.addFood(x, y);
    else culture.addCell(x, y);
    needsFrame = true;
  }
  const { camera, magnify, fit } = createMicroscope(canvas, () => { needsFrame = true; }, place);
  feedButton.addEventListener('click', () => selectTool('feed'));
  seedButton.addEventListener('click', () => selectTool('seed'));
  document.querySelector('#zoom-in').addEventListener('click', () => magnify(1.5));
  document.querySelector('#zoom-out').addEventListener('click', () => magnify(1 / 1.5));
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
      const summary = [
        `${culture.cells.length} ${culture.cells.length === 1 ? 'cell' : 'cells'}`,
        `${culture.divisions} ${culture.divisions === 1 ? 'division' : 'divisions'}`,
        `${Math.floor(culture.time)} s`,
        `${Number(camera.zoom.toFixed(1))}×`,
      ].join(' · ');
      if (readout.textContent !== summary) readout.textContent = summary;
      frameData.set([width, height, culture.time, seed, camera.x, camera.y, camera.zoom, 0]);
      let offset = 0;
      for (const cell of culture.cells) {
        instanceData.set([cell.x, cell.y, cell.size, cell.phase, cell.heading, cell.split, cell.fade, 0], offset);
        offset += 8;
      }
      for (const particle of culture.food) {
        instanceData.set([particle.x, particle.y, particle.size, particle.phase, 0, 0, 0, 0], offset);
        offset += 8;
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
