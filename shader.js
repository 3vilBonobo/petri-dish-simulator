export const shader = /* wgsl */ `
struct Frame { size: vec2f, time: f32, seed: f32, center: vec2f, zoom: f32, lamp: f32 }
struct Specimen { shape: vec4f, motion: vec4f, feeding: vec4f }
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
  var color = vec3f(0.014,0.023,0.035) + light * mix(vec3f(0.004,0.012,0.020),vec3f(0.014,0.045,0.062),min(1.0,frame.lamp));
  let water = noise(p * 4.0 + vec2f(t * 0.012, 0));
  color += vec3f(0.009,0.035,0.040) * water * (1.0 - smoothstep(0.17,0.96,r));
  let nearDust = speckle(p + vec2f(t * 0.012, -t * 0.008), 17.0, 0.040, t * 0.3);
  let farDust = speckle(p * vec2f(1.0,0.92) - vec2f(t * 0.006, -t * 0.004), 12.0, 0.17, t * 0.16);
  color += (nearDust * vec3f(0.26,0.52,0.57) + farDust * vec3f(0.078,0.135,0.18)) * (1.0 - smoothstep(0.75,0.96,r));
  if (frame.lamp > 1.5) {
    // Layer low-contrast leaf silhouettes over the dish so the animal remains readable.
    let canopy = noise(p * 4.8 + frame.seed) * (1.0 - smoothstep(0.73,0.91,r));
    let grid = rotate(p,0.46) * vec2f(11,14);
    let tile = floor(grid);
    let randomLeaf = hash(tile + frame.seed);
    let local = rotate(fract(grid)-0.5,(randomLeaf-0.5)*2.1);
    let blade = clamp((1.0-length(vec2f(local.x*2.35,local.y*5.7)))*9.0,0.0,1.0);
    let vein = gaussian(local.y,0.025) * blade;
    let fibers = noise(p*51.0+frame.seed);
    color += canopy * vec3f(0.020,0.062,0.026) * (0.25 + 0.75 * fibers);
    color += canopy * smoothstep(0.27,0.78,randomLeaf)
           * (blade * (0.19+0.69*fibers) + vein*0.36) * vec3f(0.09,0.27,0.14);
  }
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
  @location(3) @interpolate(flat) feeding: vec4f,
}

fn quadCorner(vertex: u32) -> vec2f {
  let corners = array<vec2f,4>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,1));
  return corners[vertex];
}

@vertex
fn cellVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> CellVertex {
  let specimen = specimens[index];
  let local = quadCorner(vertex) * select(select(1.06,1.56,specimen.feeding.y >= 1.0),2.52,specimen.feeding.y >= 3.0);
  return CellVertex(vec4f(project(specimen.shape.xy + local * specimen.shape.z), 0, 1),
                    local, specimen.motion, specimen.shape.w, specimen.feeding);
}

@vertex
fn foodVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> CellVertex {
  let specimen = specimens[index];
  let local = quadCorner(vertex);
  let size = max(specimen.shape.z, 1.8 / (min(frame.size.x, frame.size.y) * frame.zoom));
  return CellVertex(vec4f(project(specimen.shape.xy + local * size), 0, 1),
                    local, specimen.motion, specimen.shape.w, specimen.feeding);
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

fn swimmer(input: CellVertex, pixel: f32) -> vec4f {
  let green = input.feeding.y == 2.0;
  let t = frame.time;
  let phase = input.phase;
  let split = input.motion.y;
  let q = rotate(input.local, -input.motion.x);
  let lengthwise = select(0.83,0.67,green);
  let width = select(0.30,0.23,green);
  let roll = sin(t * 3.9 + phase);
  let bend = select(0.055,0.083,green) * sin(q.x * 2.1 + t * 2.3 + phase);
  let p = vec2f(q.x, q.y - bend);
  let taper = mix(0.77,1.13,smoothstep(-lengthwise,lengthwise,p.x));
  let splitShape = smoothstep(0.02,0.92,split);
  let a = ellipse(vec2f(p.x, p.y / taper),vec2f(lengthwise,width));
  let axis = select(vec2f(1,0),vec2f(0,1),green);
  let separation = select(0.52,0.24,green) * splitShape;
  let daughterSize = select(vec2f(0.49,0.25),vec2f(0.55,0.15),green);
  let paired = join(ellipse(p - axis * separation,daughterSize),
                    ellipse(p + axis * separation,daughterSize), mix(0.27,0.027,splitShape));
  let d = mix(a,paired,smoothstep(0.0,0.65,split));
  let fill = 1.0 - smoothstep(-pixel,pixel,d);
  let rim = gaussian(d,0.020 + pixel * 0.6);
  let tint = select(vec3f(0.25,0.69,0.81),vec3f(0.47,0.75,0.25),green);
  let grain = noise(p * vec2f(27,39) + vec2f(phase,roll));
  let anatomy = noise(p * vec2f(8,16) + vec2f(phase,roll * 0.28));
  let groove = gaussian(abs(p.y - 0.145 + p.x * p.x * 0.37),0.027 + pixel * 0.3)
               * gaussian(p.x - 0.14,0.38);
  let nucleusCenter = axis * separation * sign(dot(p,axis));
  let nucleus = gaussian(length((p - nucleusCenter + vec2f(0.14,0.03)) * vec2f(1,1.45)),0.145);
  let eyespot = gaussian(length(p - vec2f(0.43,0.065 + roll * 0.037)),0.049);
  let chloroplasts = smoothstep(0.48,0.80,anatomy) * (0.32 + grain * 0.68);
  let vacuole = gaussian(abs(length(p - vec2f(0.07,-0.055)) - 0.076),0.012 + pixel * 0.35);
  var body = tint * (0.08 + anatomy * 0.24 + grain * 0.09);
  body += vec3f(0.46,0.23,0.39) * nucleus * (0.4 + grain * 0.62);
  body += select(tint * (groove * 0.36 + vacuole * input.feeding.x * 0.60),
                 vec3f(0.72,0.22,0.06) * eyespot + tint * chloroplasts * 0.48,green);

  // The cilia use staggered phases along the perimeter. The flagellum starts at the anterior tip.
  let angle = atan2(p.y / width,p.x / lengthwise);
  let sweep = sin(angle * 9.0 - t * 25.0);
  let strands = pow(max(0.0,cos(angle * 43.0 + clamp(d,0.0,0.10) * sweep * 38.0)),7.0);
  let cilia = strands * smoothstep(0.0,0.025,d) * (1.0 - smoothstep(0.046,0.110,d));
  let flagX = p.x - lengthwise + 0.025;
  let wave = 0.13 * sin(flagX * 13.0 - t * 17.0 + phase) * smoothstep(0.0,0.32,flagX);
  let flagellum = gaussian(p.y - wave,0.008 + pixel * 0.58)
                  * smoothstep(-0.02,0.045,flagX) * (1.0 - smoothstep(0.64,0.81,flagX));
  let appendage = select(cilia * 0.68,flagellum * 0.52,green) * (1.0 - smoothstep(0.2,0.78,split));
  let alpha = fill * 0.58 + rim * 0.38 + appendage * 0.48;
  return vec4f(fill * body + tint * (rim * 0.42 + appendage), min(1.0,alpha)) * input.motion.z;
}

fn anchored(input: CellVertex, pixel: f32) -> vec4f {
  let bell = input.feeding.y == 4.0;
  let contraction = input.feeding.x;
  let swimming = input.feeding.z > 0.5;
  let split = smoothstep(0.0,0.96,input.motion.y);
  let t = frame.time;
  let p = rotate(input.local,-input.motion.x);
  let curl = sin(t * 2.4 + input.phase);
  let end = mix(0.62,-0.43,contraction);
  let base = select(-0.88,-1.62,bell);
  let start = select(base,end - 0.51,bell);
  let span = max(0.22,end - start);
  let x = (p.x - start) / span;
  let width = select(mix(0.038,0.45,pow(clamp(x,0.0,1.0),2.2)),
                     mix(0.10,0.34,smoothstep(0.0,0.99,x)),bell);
  let axis = 0.065 * curl * sin(clamp(x,0.0,1.0) * 2.8);
  let body = max(max(start - p.x,p.x - end),abs(p.y - axis) - width);
  let rounded = ellipse(p - vec2f(end - 0.16,0),vec2f(0.29,0.29));
  let normal = mix(body,rounded,smoothstep(0.28,1.0,contraction));
  let offset = select(vec2f(0.46,0),vec2f(0,0.30),bell) * split;
  let first = ellipse(p - offset,vec2f(0.52,0.26));
  let second = ellipse(p + offset,vec2f(0.52,0.26));
  let dividing = join(first,second,mix(0.18,0.035,split));
  let drifting = ellipse(p,vec2f(0.44,0.24));
  let d = select(mix(normal,dividing,split),drifting,swimming);
  let fill = 1.0 - smoothstep(-pixel,pixel,d);
  let rim = gaussian(d,0.017 + pixel * 0.8);
  let micro = noise(p * vec2f(23,38) + vec2f(input.phase,0));
  let stripes = pow(max(0.0,cos((p.y - axis) / max(width,0.045) * 17.0)),3.0);
  let pigment = select(vec3f(0.21,0.67,0.72),vec3f(0.72,0.70,0.52),bell);
  let beads = gaussian(abs(p.y - axis),0.065) * pow(max(0.0,cos((p.x + 0.3) * 24.0)),4.0);
  let ringX = select(end,-0.24,swimming);
  let mouthDist = abs(ellipse(p - vec2f(ringX,0),vec2f(0.095,max(width,0.12))));
  let mouth = gaussian(mouthDist,0.017 + pixel * 0.64);
  let brush = pow(max(0.0,cos(p.y * 112.0 - t * 24.0)),3.0) * gaussian(mouthDist,0.067);
  let cilia = (mouth * 0.54 + brush * 0.38) * (1.0 - contraction) * (1.0 - split);
  let stalkSpan = max(0.08,start - base);
  let stalkX = clamp((p.x - base) / stalkSpan,0.0,1.0);
  let stalkY = sin(stalkX * mix(3.14,32.0,contraction)) * mix(0.033,0.21,contraction)
             * sin(stalkX * 3.14159);
  let stalk = select(0.0,gaussian(p.y - stalkY,0.012 + pixel * 0.55)
              * smoothstep(base - 0.025,base,p.x) * (1.0 - smoothstep(start,start + 0.06,p.x)),
              bell && !swimming);
  let tissue = pigment * (0.10 + micro * 0.28 + select(stripes * 0.18,0.0,bell))
             + vec3f(0.38,0.24,0.42) * beads * 0.52;
  let color = tissue * fill + pigment * (rim * 0.58 + cilia + stalk * 0.48);
  return vec4f(color, min(1.0,fill * 0.55 + rim * 0.48 + cilia + stalk * 0.65)) * input.motion.z;
}

fn newSpecimen(input: CellVertex, pixel: f32) -> vec4f {
  let species = input.feeding.y;
  let p = rotate(input.local,-input.motion.x);
  let split = smoothstep(0.0,1.0,input.motion.y);
  let t = frame.time;
  if (species == 9.0) {
    let run = max(0.10,input.motion.w);
    let n = vec2f(clamp(p.x,0.0,run),0.0);
    let distanceToTube = length(p-n);
    let wall = gaussian(distanceToTube-0.085,0.021+pixel*0.65);
    let lumen = 1.0-smoothstep(0.061,0.091+pixel,distanceToTube);
    let septa = pow(max(0.0,cos(p.x*19.0)),14.0) * lumen;
    let tip = gaussian(length(p-vec2f(run,0)),0.13+pixel);
    let granules = speckle(vec2f(p.x-t*0.09,p.y),31.0,0.19,t);
    let color = vec3f(0.67,0.77,0.58)*(wall*0.67+lumen*0.22+septa*0.24+tip*0.36)
              + vec3f(0.84,0.64,0.34)*granules*lumen;
    return vec4f(color,clamp(wall*0.62+lumen*0.55+tip*0.34,0.0,1.0));
  }
  let diatom = species == 5.0;
  let algae = species == 6.0;
  var d = ellipse(p,vec2f(0.55,0.41));
  var anatomy = vec3f(0);
  var appendage = 0.0;
  var tint = vec3f(0.94,0.67,0.46);
  if (diatom) {
    let q = vec2f(p.x,p.y*(1.0+1.6*p.x*p.x));
    let valve = ellipse(q,vec2f(0.81,0.32));
    let plates = min(ellipse(q-vec2f(0,0.28*split),vec2f(0.79,0.17)),
                     ellipse(q+vec2f(0,0.28*split),vec2f(0.79,0.17)));
    d = mix(valve,plates,split);
    tint = vec3f(0.72,0.82,0.74);
    let ribs = pow(max(0.0,cos(p.x*87.0+p.y*p.y*14.0)),14.0);
    let raphe = gaussian(abs(p.y),0.018+pixel*0.45);
    anatomy = tint*(ribs*0.25+raphe*0.31)+vec3f(0.56,0.32,0.12)*noise(p*15.0)*0.43;
  } else if (algae) {
    d = ellipse(p,vec2f(0.53,0.44));
    tint = vec3f(0.46,0.83,0.32);
    let quadrant = sign(p+vec2f(0.0001));
    let daughter = ellipse(p-quadrant*0.21,vec2f(0.17,0.15));
    let daughters = (1.0-smoothstep(-0.02,0.02,daughter))*split;
    let cup = gaussian(length(p+vec2f(0.10,0))-0.28,0.14);
    anatomy = tint*(cup*0.32+daughters*0.59)
            + vec3f(0.77,0.27,0.08)*gaussian(length(p-vec2f(0.26,0.15)),0.068)*0.77;
    let x = p.x-0.48;
    let stroke = sin(x*11.0-t*22.0);
    let waveY = 0.11+0.22*smoothstep(0.0,0.57,x)*(0.65+0.35*stroke);
    let shape = min(abs(p.y-waveY),abs(p.y+waveY));
    appendage = gaussian(shape,0.010+pixel*0.60) * smoothstep(0.0,0.09,x)
              * (1.0-smoothstep(0.68,0.91,x))*(1.0-split);
  } else {
    let bud = ellipse(p-vec2f(0.52+0.17*split,0.04),vec2f(0.04+0.30*split,0.04+0.23*split));
    d = mix(d,join(d,bud,mix(0.12,0.030,split)),smoothstep(0.0,0.25,split));
    let vacuole = gaussian(abs(length(p+vec2f(0.14,-0.04))-0.19),0.025+pixel*0.40);
    anatomy = vec3f(0.50,0.26,0.20)*noise(p*18.0)+tint*vacuole*0.39;
  }
  let area = 1.0-smoothstep(-pixel,pixel,d);
  let rim = gaussian(d,0.019+pixel*0.64);
  let grain = noise(p*43.0+input.phase);
  let color = (anatomy+tint*(0.11+0.10*grain))*area+tint*(rim*0.59+appendage*0.58);
  return vec4f(color,min(1.0,area*0.65+rim*0.47+appendage*0.48))*input.motion.z;
}

fn tubeDistance(p: vec2f, start: vec2f, end: vec2f, width: f32) -> f32 {
  let segment = end - start;
  let u = clamp(dot(p-start,segment)/max(dot(segment,segment),0.0001),0.0,1.0);
  return length(p-start-segment*u)-width;
}

fn waterBear(input: CellVertex, pixel: f32) -> vec4f {
  let p = rotate(input.local,-input.motion.x);
  let incubation = input.feeding.z;
  if (incubation > 0.0) {
    let a = ellipse(p-vec2f(-0.31,0.035),vec2f(0.167,0.130));
    let b = ellipse(p-vec2f(0.02,-0.052),vec2f(0.164,0.118));
    let c = ellipse(p-vec2f(0.32,0.055),vec2f(0.143,0.120));
    let eggs = min(a,min(b,c));
    let husk = ellipse(p,vec2f(0.68,0.33));
    let membrane = gaussian(husk,0.011+pixel*0.62);
    let shell = gaussian(eggs,0.016+pixel*0.70);
    let fill = 1.0-smoothstep(-pixel,pixel,eggs);
    let embryo = noise(p*37.0 + vec2f(incubation,0.0))*smoothstep(1.10,1.92,incubation);
    let color = vec3f(0.78,0.72,0.43)*(shell*0.52+fill*(0.14+embryo*0.33))
              + vec3f(0.64,0.70,0.54)*membrane*0.21;
    return vec4f(color,clamp(fill*0.62+shell*0.53+membrane*0.24,0.0,1.0));
  }
  let stride = input.feeding.w;
  let molt = input.motion.y;
  let pace = 6.2831853 * stride;
  let roll = sin(pace*2.0) * 0.022 * select(1.0,0.0,molt>0.0);
  let q = vec2f(p.x,p.y-roll*cos(p.x*3.1));
  var d = ellipse(q-vec2f(0.49,0),vec2f(0.26,0.25));
  d = join(d,ellipse(q-vec2f(0.17,0),vec2f(0.32,0.31)),0.090);
  d = join(d,ellipse(q+vec2f(0.18,0),vec2f(0.32,0.32)),0.088);
  d = join(d,ellipse(q+vec2f(0.47,0),vec2f(0.24,0.27)),0.095);
  var legs = 10.0;
  var claws = 0.0;
  for (var pair = 0; pair < 4; pair++) {
    let position = 0.37 - f32(pair)*0.274;
    for (var side = 0; side < 2; side++) {
      let signY = select(-1.0,1.0,side == 1);
      let phase = pace - f32(pair)*1.32 + f32(side)*3.1415927;
      let swing = sin(phase)*(1.0-smoothstep(0.0,0.24,molt));
      let lift = max(0.0,cos(phase));
      let hip = vec2f(position,signY*0.21);
      let knee = vec2f(position+0.047+swing*0.068,signY*(0.37-lift*0.030));
      let hind = select(0.0,-0.122,pair==3);
      let foot = vec2f(position+hind+swing*0.155,signY*(0.53-lift*0.089));
      legs = min(legs,min(tubeDistance(q,hip,knee,0.073),tubeDistance(q,knee,foot,0.049)));
      for (var claw = 0; claw < 3; claw++) {
        let start = foot + vec2f((f32(claw)-1.0)*0.025,0);
        let point = start + vec2f(-0.047+f32(claw)*0.008,signY*0.068);
        claws = max(claws,1.0-smoothstep(0.0,pixel+0.007,tubeDistance(q,start,point,0.009)));
      }
    }
  }
  let body = 1.0-smoothstep(-pixel,pixel,d);
  let legFill = 1.0-smoothstep(-pixel,pixel,legs);
  let rim = gaussian(d,0.021+pixel*0.56);
  let folds = pow(max(0.0,cos((q.x+q.y*q.y*0.55)*22.5)),8.0) * smoothstep(0.12,0.29,abs(q.y));
  let eyes = gaussian(length(vec2f(q.x-0.55,abs(q.y)-0.113)),0.031+pixel*0.15);
  let stylet = gaussian(abs(q.y),0.023+pixel*0.35)*gaussian(q.x-0.57,0.127);
  let gut = gaussian(length(vec2f((q.x+0.12)*0.54,q.y+0.023)),0.148);
  let granules = noise(q*37.0+vec2f(input.phase,0));
  let cuticle = vec3f(0.62,0.78,0.68);
  let digestive = mix(vec3f(0.25,0.27,0.15),vec3f(0.43,0.66,0.23),input.motion.w);
  var tissue = cuticle*(0.17+granules*0.18+folds*0.23) + digestive*gut*(0.36+0.64*granules);
  tissue = mix(tissue,vec3f(0.018,0.025,0.023),eyes*0.94);
  tissue += vec3f(0.78,0.75,0.53)*stylet*0.51;
  let color = tissue*body+cuticle*(rim*0.58+legFill*(1.0-body)*0.29)+vec3f(0.88,0.84,0.66)*claws*0.63;
  return vec4f(color,clamp(body*0.67+rim*0.44+legFill*0.58+claws*0.51,0.0,1.0))*input.motion.z;
}

fn addedCulture(input: CellVertex, pixel: f32) -> vec4f {
  let species = input.feeding.y;
  let p = rotate(input.local,-input.motion.x);
  let progress = input.motion.y;
  let t = frame.time;
  if (species == 12.0) {
    let radius = length(p);
    let z = sqrt(max(0.0,1.0-pow(radius/0.80,2.0)));
    let globe = vec2f(atan2(p.x/0.80,z),asin(clamp(p.y/0.80,-1.0,1.0)));
    let dots = speckle(globe+vec2f(input.feeding.w*0.68,0),9.2,0.17,t*0.15);
    let fill = 1.0-smoothstep(0.80-pixel,0.80+pixel,radius);
    let rim = gaussian(radius-0.8,0.019+pixel*0.6);
    let spin = rotate(p,-input.feeding.w*0.64);
    var offspring = 0.0;
    for (var i = 0; i < 3; i++) {
      let angle = f32(i)*2.0944;
      let center = vec2f(cos(angle),sin(angle))*(0.30+0.20*progress);
      let daughter = length(spin-center);
      let daughterRadius = 0.065+0.17*progress;
      offspring += gaussian(daughter-daughterRadius,0.017+pixel*0.45)*0.63
                 + (1.0-smoothstep(daughterRadius-pixel,daughterRadius+pixel,daughter))*0.31;
    }
    offspring *= smoothstep(0.01,0.40,progress);
    let color = vec3f(0.37,0.77,0.31)*(fill*(0.09+dots*0.85+offspring*0.77)+rim*0.51);
    return vec4f(color,clamp(fill*(0.19+dots*0.54+offspring*0.47)+rim*0.48,0.0,1.0))*input.motion.z;
  }
  if (species == 13.0) {
    var shell = 10.0;
    var seams = 0.0;
    for (var i = 0; i < 8; i++) {
      let angle = f32(i)*0.76;
      let center = vec2f(cos(angle),sin(angle))*(0.046+0.064*f32(i));
      let chamber = length(p-center)-(0.12+0.038*f32(i));
      shell = min(shell,chamber);
      seams = max(seams,gaussian(chamber,0.013+pixel*0.48));
    }
    let body = 1.0-smoothstep(-pixel,pixel,shell);
    let pores = speckle(p,34.0,0.13,t*0.02);
    let r = length(p);
    let direction = atan2(p.y,p.x);
    let sweep = sin(r*12.0+t*1.08+input.phase)*0.20;
    let threads = pow(max(0.0,cos(direction*16.0+sweep)),31.0);
    let forks = pow(max(0.0,cos(direction*29.0-r*8.0+sweep)),40.0);
    let reach = 1.08+0.85*input.feeding.x;
    let nets = (threads+forks*0.56)*smoothstep(0.44,0.84,r)
             *(1.0-smoothstep(reach-0.42,reach,r))*(1.0-body);
    let tint = vec3f(0.85,0.72,0.58);
    let color = body*tint*(0.23+noise(p*14.0)*0.34+seams*0.36-pores*0.16)+nets*tint*0.53;
    return vec4f(color,clamp(body*0.83+nets*0.54,0.0,1.0));
  }
  let mouth = mix(0.51,0.69,input.feeding.x);
  let q = vec2f(p.x,p.y-0.05*sin(p.x*3.1+t*1.2));
  var d = ellipse(q-vec2f(-0.02,0),vec2f(0.62,0.23));
  d = join(d,ellipse(q-vec2f(mouth-0.12,0),vec2f(0.30,0.21)),0.13);
  d = join(d,ellipse(q+vec2f(0.61,0),vec2f(0.25,0.095)),0.09);
  let crown = vec2f(q.x-mouth,abs(q.y)-0.16);
  let ringRadius = length(crown*vec2f(1.0,0.89));
  let angle = atan2(crown.y,crown.x);
  let cilia = pow(max(0.0,cos(angle*22.0-t*43.0)),6.0)
            * gaussian(ringRadius-0.135,0.040+pixel*0.56);
  let crownRing = gaussian(ringRadius-0.104,0.022+pixel*0.55);
  let fill = 1.0-smoothstep(-pixel,pixel,d);
  let rim = gaussian(d,0.015+pixel*0.58);
  let gut = gaussian(length((q+vec2f(0.21,0))*vec2f(0.57,1.62)),0.18);
  let jaw = gaussian(length(q-vec2f(0.29,0)),0.075+0.017*cos(t*16.0));
  let egg = gaussian(abs(length(p+vec2f(0.71,-0.23))-0.11),0.018+pixel*0.55)*progress;
  let tint = vec3f(0.64,0.79,0.70);
  let color = fill*(tint*(0.11+noise(q*28.0)*0.23+jaw*0.46)+gut*vec3f(0.28,0.48,0.21))
            + tint*(rim*0.43+(cilia*0.57+crownRing*0.34)*(0.26+input.feeding.x*0.74))
            + egg*vec3f(0.81,0.70,0.47);
  return vec4f(color,clamp(fill*0.56+rim*0.42+cilia*0.43+crownRing*0.26+egg*0.53,0.0,1.0))*input.motion.z;
}

@fragment
fn cellFragment(input: CellVertex) -> @location(0) vec4f {
  let pixel = max(length(fwidth(input.local)) * 0.65,0.001);
  if (input.feeding.y >= 11.0) { return addedCulture(input,pixel); }
  if (input.feeding.y == 10.0) { return waterBear(input,pixel); }
  if (input.feeding.y >= 5.0) { return newSpecimen(input,pixel); }
  if (input.feeding.y >= 3.0) { return anchored(input,pixel); }
  if (input.feeding.y >= 1.0) { return swimmer(input,pixel); }
  let t = frame.time;
  let s = input.phase + frame.seed * 0.239;
  let splitting = input.motion.y;
  let p = rotate(input.local, -input.motion.x);
  let warp = vec2f(noise(p * 8.0 + vec2f(s,t * 0.19)), noise(p * 8.0 + vec2f(t * 0.15,s + 62.0))) - 0.5;
  let q = p + warp * 0.052;
  let wave = 0.5 + 0.5 * sin(t * 0.79 + s);
  let reach = input.motion.w;
  let bend = 0.10 * sin(t * 0.82 + s);
  let meal = input.feeding.xy;
  let feeding = input.feeding.z;
  let closure = clamp(feeding, 0.0, 1.0);
  let digestion = clamp(feeding - 1.0, 0.0, 1.0);
  var field = ellipse(rotate(q, -0.18), vec2f(0.39,0.255));
  field = join(field, ellipse(rotate(q - vec2f(0.27 + 0.21 * reach,bend), bend),
                             vec2f(0.19 + 0.09 * reach,0.115)), 0.135);
  field = join(field, ellipse(rotate(q - vec2f(-0.25 - 0.12 * reach,-0.055), 0.27),
                             vec2f(0.16,0.105)), 0.13);
  field = join(field, ellipse(rotate(q - vec2f(-0.08,-0.13 - 0.07 * wave), -0.85),
                             vec2f(0.18,0.10)), 0.14);
  if (feeding > 0.0 && feeding < 1.1) {
    let spread = mix(0.16, 0.041, smoothstep(0.27,0.97,closure));
    let tip = mix(vec2f(0.25,0), meal + vec2f(0.047,0), smoothstep(0.0,0.75,closure));
    let base = mix(tip, vec2f(0.17,0), 0.52);
    let extent = max(0.12, length(tip - base) + 0.105);
    let cups = join(ellipse(q - base - vec2f(0,spread), vec2f(extent,0.070)),
                    ellipse(q - base + vec2f(0,spread), vec2f(extent,0.070)), 0.042);
    field = mix(field, join(field,cups,0.11), smoothstep(0.0,0.18,closure) * (1.0 - smoothstep(1.0,1.10,feeding)));
  }

  let separation = 0.10 + 0.42 * splitting;
  let left = ellipse(q + vec2f(separation,0), vec2f(0.29,0.202));
  let right = ellipse(q - vec2f(separation,0), vec2f(0.29,0.202));
  let furrow = join(left, right, mix(0.32, 0.055, splitting));
  field = mix(field, furrow, smoothstep(0.0,0.51,splitting));
  let fine = noise(q * 39.0 + vec2f(s,t * 0.14));
  let d = field + (fine - 0.5) * 0.009;
  let aa = pixel;
  let mealCenter = mix(meal, vec2f(0.14,0.10), smoothstep(0.0,0.84,digestion));
  let preyDistance = length(p - mealCenter);
  if (d > 0.027 && (feeding <= 0.0 || preyDistance > 0.10)) { discard; }

  let fill = 1.0 - smoothstep(-aa, aa, d);
  let membrane = gaussian(d, 0.0028 + aa * 0.6);
  let innerRim = gaussian(d + 0.011, 0.0045 + aa * 0.4) * (0.25 + fine * 0.35);
  let penumbra = gaussian(d - 0.005, 0.012) * 0.17;
  let edgeLight = clamp(0.50 + q.y * 1.1 - q.x * 0.31 + warp.x * 0.38, 0.14, 1.0);
  let edgeColor = mix(vec3f(0.23,0.51,0.67), vec3f(0.67,0.94,0.76), edgeLight);
  let edge = (membrane * (0.32 + edgeLight * 0.68) + innerRim + penumbra) * (0.53 + 0.51 * fine);

  let stream = input.feeding.w;
  let flow = q - vec2f(stream * (0.28 + 0.72 * exp(-15.0 * q.y * q.y)),
                       0.028 * sin(q.x * 8.0 - stream * 3.0));
  let turbulence = vec2f(noise(flow * 6.0 + vec2f(s,0)), noise(flow * 6.0 + vec2f(s,19)));
  let folds = noise(flow * 13.0 + turbulence * 3.8) * 0.72 + fine * 0.28;
  let coarse = noise(flow * 6.0 + turbulence * 2.4);
  let trabeculae = gaussian(folds - 0.47, 0.054) * smoothstep(0.36,0.72,coarse);
  let cytoplasm = vec3f(0.015,0.071,0.074) + vec3f(0.035,0.24,0.20) * folds * coarse;
  let granules = speckle(flow + turbulence * 0.065, 37.0, 0.135, t * 0.62);
  let micro = speckle(flow + turbulence * 0.039, 75.0, 0.12, -t * 0.38);
  let pigment = mix(vec3f(0.17,0.70,0.62), vec3f(0.64,0.71,0.25), smoothstep(0.40,0.77,coarse));

  let nucleusCenter = vec2f(-0.066 + 0.025 * sin(t * 0.57 + s), 0.031 + 0.022 * cos(t * 0.48));
  let nuclearSplit = smoothstep(0.04,0.56,splitting);
  let direction = select(-1.0,1.0,q.x >= nucleusCenter.x);
  let center = mix(nucleusCenter, vec2f(direction * separation,0.013), nuclearSplit);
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
  let mealVisibility = select(0.0, 1.0 - smoothstep(0.45,1.0,digestion), feeding > 0.0);
  let prey = gaussian(preyDistance, mix(0.052,0.022,digestion) + aa * 0.5) * mealVisibility;
  let vacuoleRim = gaussian(preyDistance - 0.089, 0.008 + aa * 0.55) * mealVisibility
                 * smoothstep(0.68,1.0,closure) * fill;
  color += vec3f(0.92,0.64,0.25) * prey * 0.85 + vec3f(0.22,0.59,0.49) * vacuoleRim * 0.55;
  let alpha = fill * (0.40 + 0.32 * nucleus) + edge * 0.47 + prey * 0.60;
  return vec4f(max(color + edgeColor * edge,vec3f(0)), clamp(alpha,0.0,1.0)) * input.motion.z;
}
`;
