export const shader = /* wgsl */ `
struct Frame { size: vec2f, time: f32, seed: f32, center: vec2f, zoom: f32, padding: f32 }
struct Specimen { shape: vec4f, motion: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> specimens: array<Specimen>;

fn project(p: vec2f) -> vec2f {
  return (p - frame.center) * frame.zoom * min(frame.size.x, frame.size.y) / frame.size;
}

fn hash(p: vec2f) -> f32 {
  let q = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  let r = q + dot(q, q.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1,0)), u.x),
             mix(hash(i + vec2f(0,1)), hash(i + vec2f(1,1)), u.x), u.y);
}

fn rotate(p: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

fn gaussian(d: f32, width: f32) -> f32 {
  let x = d / width;
  return exp(-x * x);
}

fn speckle(p: vec2f, scale: f32, radius: f32, time: f32) -> f32 {
  let grid = p * scale;
  let id = floor(grid);
  let h = hash(id + frame.seed);
  let jitter = vec2f(h, hash(id + 81.31));
  let center = 0.5 + 0.23 * (2.0 * jitter - 1.0) + 0.10 * sin(vec2f(time) + jitter * 6.28);
  let d = length(fract(grid) - center);
  return (0.25 + 0.75 * h * h) * (1.0 - smoothstep(radius * 0.30, radius, d));
}

@vertex
fn fieldVertex(@builtin(vertex_index) vertex: u32) -> @builtin(position) vec4f {
  let points = array<vec2f, 3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(points[vertex], 0, 1);
}

@fragment
fn fieldFragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let screen = (pixel.xy * 2.0 - frame.size) / min(frame.size.x, frame.size.y);
  let p = vec2f(screen.x, -screen.y) / frame.zoom + frame.center;
  let t = frame.time;
  let r = length(p);
  let light = gaussian(length((p - vec2f(-0.25,-0.15)) * vec2f(0.82,1.08)), 0.76);
  let floorGrain = hash(pixel.xy + 6.17) - 0.5;
  var color = vec3f(0.014,0.023,0.035) + light * vec3f(0.014,0.045,0.062);
  let water = noise(p * 4.0 + vec2f(t * 0.012, 0));
  color += vec3f(0.009,0.035,0.040) * water * (1.0 - smoothstep(0.17,0.96,r));
  let nearDust = speckle(p + vec2f(t * 0.012, -t * 0.008), 17.0, 0.040, t * 0.3);
  let farDust = speckle(p * vec2f(1.0,0.92) - vec2f(t * 0.006, -t * 0.004), 12.0, 0.17, t * 0.16);
  color += (nearDust * vec3f(0.26,0.52,0.57) + farDust * vec3f(0.078,0.135,0.18)) * (1.0 - smoothstep(0.75,0.96,r));
  let reflectance = 0.30 + 0.70 * pow(clamp(0.5 + dot(p / max(r,0.001), vec2f(-0.35,-0.35)), 0.0,1.0), 3.0);
  let glass = gaussian(r - 0.918, 0.004) * 0.40 + gaussian(r - 0.934, 0.0018) * 0.60
            + gaussian(r - 0.954, 0.0033) * 0.22 + gaussian(r - 0.944, 0.012) * 0.14;
  color = color * (1.0 - 0.38 * smoothstep(0.93,0.97,r)) + glass * reflectance * vec3f(0.38,0.64,0.82);
  return vec4f(max(color + 0.009 * floorGrain, vec3f(0)),1);
}

struct CellVertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) motion: vec4f,
  @location(2) @interpolate(flat) phase: f32,
}

fn quadCorner(vertex: u32) -> vec2f {
  let corners = array<vec2f,4>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,1));
  return corners[vertex];
}

@vertex
fn cellVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> CellVertex {
  let specimen = specimens[index];
  let local = quadCorner(vertex) * 1.06;
  return CellVertex(vec4f(project(specimen.shape.xy + local * specimen.shape.z), 0, 1),
                    local, specimen.motion, specimen.shape.w);
}

@vertex
fn foodVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> CellVertex {
  let specimen = specimens[index];
  let local = quadCorner(vertex);
  let size = max(specimen.shape.z, 1.8 / (min(frame.size.x, frame.size.y) * frame.zoom));
  return CellVertex(vec4f(project(specimen.shape.xy + local * size), 0, 1),
                    local, specimen.motion, specimen.shape.w);
}

@fragment
fn foodFragment(input: CellVertex) -> @location(0) vec4f {
  let r = length(input.local);
  let alpha = (1.0 - smoothstep(0.13, 1.0, r)) * (0.32 + 0.16 * sin(input.phase));
  return vec4f(vec3f(0.87,0.68,0.32) * alpha, alpha);
}

fn ellipse(p: vec2f, radii: vec2f) -> f32 {
  return (length(p / radii) - 1.0) * min(radii.x, radii.y);
}

fn join(a: f32, b: f32, soft: f32) -> f32 {
  let h = max(soft - abs(a - b), 0.0) / soft;
  return min(a, b) - h * h * soft * 0.25;
}

fn vacuole(p: vec2f, center: vec2f, size: vec2f, phase: f32) -> vec3f {
  let q = rotate(p - center, phase);
  let d = ellipse(q, size);
  let cavity = 1.0 - smoothstep(-0.013, -0.003, d);
  let rim = gaussian(d, 0.0028) * (0.28 + 0.32 * smoothstep(-size.y,size.y,q.y));
  let shine = gaussian(length(q - size * vec2f(-0.39,0.55)), 0.007);
  return vec3f(-0.032,-0.093,-0.084) * cavity + vec3f(0.16,0.49,0.47) * (rim + 0.36 * shine);
}

@fragment
fn cellFragment(input: CellVertex) -> @location(0) vec4f {
  let t = frame.time;
  let s = input.phase + frame.seed * 0.239;
  let splitting = input.motion.y;
  let p = rotate(input.local, -input.motion.x - (1.0 - splitting) * 0.15 * sin(t * 0.22 + s));
  let warp = vec2f(noise(p * 8.0 + vec2f(s,t * 0.19)), noise(p * 8.0 + vec2f(t * 0.15,s + 62.0))) - 0.5;
  let q = p + warp * 0.052;
  let wave = 0.5 + 0.5 * sin(t * 0.79 + s);
  let reach = 0.5 + 0.5 * sin(t * 1.07 + s * 0.7);
  var field = ellipse(rotate(q, -0.33), vec2f(0.365,0.243));
  field = join(field, ellipse(rotate(q - vec2f(-0.31 - 0.12 * wave,0.086 + 0.065 * wave), -0.43),
                             vec2f(0.19 + 0.07 * wave,0.083)), 0.132);
  field = join(field, ellipse(rotate(q - vec2f(0.23 + 0.13 * reach,0.164 + 0.073 * reach), -0.84 + 0.28 * reach),
                             vec2f(0.158 + 0.067 * reach,0.085)), 0.107);
  field = join(field, ellipse(rotate(q - vec2f(0.33,-0.135 - 0.059 * wave), 0.31),
                             vec2f(0.169,0.082 + 0.019 * wave)), 0.092);
  field = join(field, ellipse(rotate(q - vec2f(-0.16,-0.189 - 0.055 * reach), -1.14),
                             vec2f(0.132 + 0.04 * reach,0.087)), 0.12);

  let separation = 0.10 + 0.42 * splitting;
  let left = ellipse(q + vec2f(separation,0), vec2f(0.29,0.202));
  let right = ellipse(q - vec2f(separation,0), vec2f(0.29,0.202));
  let furrow = join(left, right, mix(0.32, 0.055, splitting));
  field = mix(field, furrow, smoothstep(0.0,0.51,splitting));
  let fine = noise(q * 39.0 + vec2f(s,t * 0.14));
  let d = field + (fine - 0.5) * 0.009;
  let aa = max(fwidth(d), 0.001);
  if (d > 0.027) { discard; }

  let fill = 1.0 - smoothstep(-aa, aa, d);
  let membrane = gaussian(d, 0.0028 + aa * 0.6);
  let innerRim = gaussian(d + 0.011, 0.0045 + aa * 0.4) * (0.25 + fine * 0.35);
  let penumbra = gaussian(d - 0.005, 0.012) * 0.17;
  let edgeLight = clamp(0.50 + q.y * 1.1 - q.x * 0.31 + warp.x * 0.38, 0.14, 1.0);
  let edgeColor = mix(vec3f(0.23,0.51,0.67), vec3f(0.67,0.94,0.76), edgeLight);
  let edge = (membrane * (0.32 + edgeLight * 0.68) + innerRim + penumbra) * (0.53 + 0.51 * fine);

  let flow = rotate(q, -t * 0.21 + 0.24 * sin(t * 0.59 + length(q) * 9.0));
  let turbulence = vec2f(noise(flow * 6.0 + vec2f(s,0)), noise(flow * 6.0 + vec2f(s,19)));
  let folds = noise(flow * 13.0 + turbulence * 3.8) * 0.72 + fine * 0.28;
  let coarse = noise(flow * 6.0 + turbulence * 2.4);
  let trabeculae = gaussian(folds - 0.47, 0.054) * smoothstep(0.36,0.72,coarse);
  let cytoplasm = vec3f(0.015,0.071,0.074) + vec3f(0.035,0.24,0.20) * folds * coarse;
  let granules = speckle(flow + turbulence * 0.065, 37.0, 0.135, t * 0.62);
  let micro = speckle(flow + turbulence * 0.039, 75.0, 0.12, -t * 0.38);
  let pigment = mix(vec3f(0.17,0.70,0.62), vec3f(0.64,0.71,0.25), smoothstep(0.40,0.77,coarse));

  let nucleusCenter = vec2f(-0.066 + 0.025 * sin(t * 0.57 + s), 0.031 + 0.022 * cos(t * 0.48));
  let dividedCenter = vec2f(select(-separation,separation,q.x >= 0.0), 0.013);
  let center = mix(nucleusCenter, dividedCenter, smoothstep(0.02,0.66,splitting));
  let n = rotate(q - center, -0.3 + 0.22 * sin(t * 0.45));
  let nd = ellipse(n + warp * 0.014, vec2f(0.116,0.094));
  let nucleus = 1.0 - smoothstep(-aa, aa, nd);
  let chromatin = noise(n * 55.0 + turbulence * 2.0);
  let chromatinClumps = smoothstep(0.40,0.76,chromatin);
  let nucleolus = gaussian(length(n - vec2f(0.027,0.019)), 0.026);
  let nuclearLight = vec3f(0.40,0.20,0.31) * (0.32 + 0.9 * chromatinClumps)
                   + nucleolus * vec3f(0.39,0.27,0.12)
                   + speckle(n,89.0,0.21,t * 0.22) * vec3f(0.46,0.22,0.18);

  var color = cytoplasm + trabeculae * vec3f(0.056,0.20,0.17) + pigment * (granules * 0.75 + micro * 0.33);
  color += vacuole(q, vec2f(-0.246, 0.066 + 0.016 * wave), vec2f(0.056,0.045), 0.42);
  color += vacuole(q, vec2f(0.093 + reach * 0.024,-0.097), vec2f(0.041,0.032), -0.65);
  color += vacuole(q, vec2f(0.216,0.104 + reach * 0.035), vec2f(0.063,0.042), 0.34);
  color += vacuole(q, vec2f(-0.168,-0.159), vec2f(0.034,0.027), 0.56);
  color = mix(color, nuclearLight, 0.81 * nucleus);
  color += gaussian(nd, 0.0035 + aa * 0.35) * vec3f(0.22,0.115,0.146) * (0.45 + chromatin);
  color *= fill * (0.63 + 0.37 * smoothstep(0.002,0.074,-d));
  return vec4f(max(color + edgeColor * edge,vec3f(0)), clamp(fill * (0.40 + 0.32 * nucleus) + edge * 0.47,0.0,1.0)) * input.motion.z;
}
`;
