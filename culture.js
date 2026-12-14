export const CELL_LIMIT = 72;
export const FOOD_LIMIT = 520;
const DISH_EDGE = 0.875;
export const AMOEBA = 0;
export const PARAMECIUM = 1;
export const EUGLENA = 2;
export const STENTOR = 3;
export const VORTICELLA = 4;
export const NAVICULA = 5;
export const CHLAMYDOMONAS = 6;
export const DICTYOSTELIUM = 7;
export const YEAST = 8;
export const NEUROSPORA = 9;
export const TARDIGRADE = 10;
export const ROTIFER = 11;
export const VOLVOX = 12;
export const FORAM = 13;
const TARDIGRADE_ADULT = 0.102;
export const TARDIGRADE_INCUBATION = 24;
const TARDIGRADE_CLUTCH_INTERVAL = 48;
export const usesLamp = (kind) => kind === EUGLENA || kind === NAVICULA || kind === CHLAMYDOMONAS || kind === VOLVOX;
const START_SIZE = [0.056, 0.040, 0.028, 0.066, 0.045, 0.035, 0.024, 0.027, 0.026, 0.025, TARDIGRADE_ADULT,0.067,0.058,0.060];
const MATURE_SIZE = [0.113, 0.060, 0.042, 0.097, 0.068, 0.044, 0.048, 0.041, 0.034, 0.025,0.102,0.096,0.102,0.105];
const DIVISION_TIME = 3.2;
export const ENGULF_TIME = 0.85;
export const DIGEST_TIME = 1.4;

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function insideDish(x, y, edge = DISH_EDGE) {
  const ratio = edge / Math.max(edge, Math.hypot(x, y));
  return [x * ratio, y * ratio];
}

export function createCulture(seed = 27, kind = AMOEBA) {
  const random = randomGenerator(seed);
  const cells = [];
  const food = [];
  let time = 0;
  let divisions = 0;
  let clutches = 0;
  let hatches = 0;
  let illuminated = true;

  function addCell(x, y, species = kind, size = START_SIZE[species], energy = 0.37) {
    if (cells.length >= CELL_LIMIT) return false;
    const [px, py] = insideDish(x, y, DISH_EDGE - size);
    cells.push({
      x: px, y: py, kind: species, size, energy, reverse: 0, settling: 0, contraction: 0, heading: random() * Math.PI * 2,
      phase: random() * 100, split: 0, fade: 1,
      stride: random(), extension: 0, stream: 0, meal: null, activeTip: true,
    });
    return true;
  }

  function addFood(x, y) {
    if (food.length >= FOOD_LIMIT) return false;
    const count = Math.min(42, FOOD_LIMIT - food.length);
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * 0.115;
      const [px, py] = insideDish(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      food.push({ x: px, y: py, size: 0.0025 + random() * 0.003, phase: random() * 50 });
    }
    return true;
  }

  function tendCell(cell, dt, count) {
    if (cell.kind === TARDIGRADE) {
      tendWaterBear(cell, dt);
      return;
    }
    if (cell.kind >= ROTIFER) {
      tendAdditionalCulture(cell, dt);
      return;
    }
    if (cell.kind >= NAVICULA && tendNewSpecies(cell, dt)) return;
    if (cell.split > 0) {
      cell.split += dt / DIVISION_TIME;
      if (cell.split < 1) return;
      const axis = cell.heading + (cell.kind === EUGLENA ? Math.PI / 2 : 0);
      const offset = cell.size * (cell.kind === EUGLENA ? 0.24 : 0.52);
      const offsetX = Math.cos(axis) * offset;
      const offsetY = Math.sin(axis) * offset;
      const daughterSize = cell.size * Math.SQRT1_2;
      cell.split = 0;
      if (!addCell(cell.x + offsetX, cell.y + offsetY, cell.kind, daughterSize, 0.46)) return;
      const daughter = cells.at(-1);
      if (cell.kind === STENTOR || cell.kind === VORTICELLA) daughter.settling = cell.kind === VORTICELLA ? 6 : 2;
      else [cell.x, cell.y] = insideDish(cell.x - offsetX, cell.y - offsetY, DISH_EDGE - daughterSize);
      cell.size = daughterSize;
      cell.energy = 0.46;
      cells.at(-1).heading = cell.heading;
      if (cell.kind < STENTOR && cell.kind !== EUGLENA) cell.heading += Math.PI;
      else if (cell.kind === EUGLENA) cell.heading += 0.28;
      divisions++;
      return;
    }

    if (cell.kind === STENTOR || cell.kind === VORTICELLA) {
      tendAttached(cell, dt);
      return;
    }
    if (cell.kind === PARAMECIUM || cell.kind === EUGLENA) {
      swim(cell, dt);
      return;
    }
    cell.energy = Math.max(0, cell.energy - dt * 0.004);
    if (cell.energy > 0.39 && cell.size < MATURE_SIZE[cell.kind]) {
      const growth = Math.min(MATURE_SIZE[cell.kind] - cell.size, dt * 0.00062 * Math.min(1, (cell.energy - 0.35) * 2.6));
      cell.size += growth;
      cell.energy -= growth * 3.2;
    }
    cell.fade = Math.min(1, Math.max(0, cell.fade + dt * (cell.energy > 0 ? 0.28 : -0.07)));
    if (cell.meal) {
      cell.meal.age += dt;
      cell.stream += dt * 0.1;
      if (cell.meal.age < ENGULF_TIME + DIGEST_TIME) return;
      cell.meal = null;
      cell.energy = Math.min(1.3, cell.energy + 0.28);
    }

    let targetIndex = -1;
    let nearest = 0.32 ** 2;
    for (let i = 0; i < food.length; i++) {
      const particle = food[i];
      const distance = (particle.x - cell.x) ** 2 + (particle.y - cell.y) ** 2;
      if (distance < nearest) {
        targetIndex = i;
        nearest = distance;
      }
    }
    const target = food[targetIndex];
    if (target && nearest < (cell.size * 0.61) ** 2) {
      const dx = target.x - cell.x;
      const dy = target.y - cell.y;
      const turn = Math.atan2(dy, dx) - cell.heading;
      const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(angle) < 0.45 || nearest < (cell.size * 0.17) ** 2) {
        const c = Math.cos(cell.heading);
        const s = Math.sin(cell.heading);
        cell.meal = { age: 0, x: (c * dx + s * dy) / cell.size, y: (c * dy - s * dx) / cell.size };
        food.splice(targetIndex, 1);
        return;
      }
    }

    if (cell.size >= MATURE_SIZE[cell.kind] && cell.energy >= 0.80 && cells.length < CELL_LIMIT) {
      cell.split = 0.001;
      return;
    }

    if (target) {
      const turn = Math.atan2(target.y - cell.y, target.x - cell.x) - cell.heading;
      cell.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 2.6);
    } else {
      cell.heading += (Math.sin(time * 0.45 + cell.phase) * 0.7 + 0.10) * dt;
    }
    // Extend first. The body follows as the leading lobe begins to retract.
    cell.stride = (cell.stride + dt / 2.1) % 1;
    cell.extension = Math.sin(Math.PI * cell.stride) ** 2;
    const advance = Math.max(0, Math.sin(Math.PI * (cell.stride - 0.32) / 0.68)) ** 2;
    const speed = (target ? 0.067 : 0.024) * advance;
    cell.stream += dt * (0.03 + 0.35 * advance + 0.18 * cell.extension);
    let dx = Math.cos(cell.heading) * speed;
    let dy = Math.sin(cell.heading) * speed;
    for (let i = 0; i < count; i++) {
      const neighbor = cells[i];
      if (neighbor === cell) continue;
      const x = cell.x - neighbor.x;
      const y = cell.y - neighbor.y;
      const distance = Math.hypot(x, y);
      const spacing = (cell.size + neighbor.size) * 0.43;
      if (distance > 0 && distance < spacing) {
        const strength = (1 - distance / spacing) * 0.066 / distance;
        dx += x * strength;
        dy += y * strength;
      }
    }
    [cell.x, cell.y] = insideDish(cell.x + dx * dt, cell.y + dy * dt, DISH_EDGE - cell.size);
  }

  function swim(cell, dt) {
    const isEuglena = cell.kind === EUGLENA;
    if (isEuglena) {
      // The lamp creates a broad field, brightest on the upper-left side.
      const light = illuminated ? Math.max(0.35, 1 - Math.hypot(cell.x + 0.32, cell.y - 0.35) * 0.55) : 0;
      cell.energy += dt * (0.041 * light - 0.010);
    } else {
      cell.energy -= dt * 0.007;
      const grooveX = cell.x + Math.cos(cell.heading) * cell.size * 0.14 - Math.sin(cell.heading) * cell.size * 0.23;
      const grooveY = cell.y + Math.sin(cell.heading) * cell.size * 0.14 + Math.cos(cell.heading) * cell.size * 0.23;
      let closest = -1;
      let distance = 0.085 ** 2;
      for (let i = 0; i < food.length; i++) {
        const candidate = (food[i].x - grooveX) ** 2 + (food[i].y - grooveY) ** 2;
        if (candidate < distance) {
          closest = i;
          distance = candidate;
        }
      }
      if (closest >= 0) {
        const particle = food[closest];
        const suction = Math.min(1, dt * 3);
        particle.x += (grooveX - particle.x) * suction;
        particle.y += (grooveY - particle.y) * suction;
        if (distance < 0.015 ** 2) {
          food.splice(closest, 1);
          cell.energy += 0.19;
          cell.extension = 1;
        }
      }
      cell.extension = Math.max(0, cell.extension - dt * 0.44);
    }
    cell.energy = Math.max(0, Math.min(1.3, cell.energy));
    cell.fade = Math.min(1, Math.max(0, cell.fade + dt * (cell.energy > 0 ? 0.28 : -0.07)));
    if (cell.energy > 0.39) {
      cell.size = Math.min(MATURE_SIZE[cell.kind], cell.size + dt * 0.00065 * Math.min(1, 2 * (cell.energy - 0.35)));
      if (cell.size >= MATURE_SIZE[cell.kind] && cell.energy >= 0.78 && cells.length < CELL_LIMIT) {
        cell.split = 0.001;
        return;
      }
    }

    cell.stride += dt * (isEuglena ? 3.2 : 2.4);
    const edge = DISH_EDGE - cell.size;
    const headingOut = Math.cos(cell.heading) * cell.x + Math.sin(cell.heading) * cell.y > 0;
    if (Math.hypot(cell.x, cell.y) > edge - 0.025 && headingOut && cell.reverse <= 0) {
      if (isEuglena) cell.heading += 1.6;
      else cell.reverse = 0.68;
    }
    let speed = isEuglena ? 0.106 : 0.152;
    if (cell.reverse > 0) {
      cell.reverse = Math.max(0, cell.reverse - dt);
      if (cell.reverse > 0.32) speed *= -0.72;
      else {
        cell.heading += dt * 7.2;
        speed *= 0.22;
      }
    } else {
      cell.heading += dt * (0.27 + 0.65 * Math.sin(cell.stride + cell.phase));
    }
    const roll = 0.14 * Math.sin(cell.stride * 2);
    [cell.x, cell.y] = insideDish(
      cell.x + dt * speed * Math.cos(cell.heading + roll),
      cell.y + dt * speed * Math.sin(cell.heading + roll),
      edge,
    );
  }

  function tendAttached(cell, dt) {
    cell.energy = Math.max(0, cell.energy - dt * 0.006);
    cell.fade = Math.min(1, Math.max(0, cell.fade + dt * (cell.energy > 0 ? 0.28 : -0.07)));
    cell.contraction = Math.max(0, cell.contraction - dt * 0.75);
    if (cell.settling > 0) {
      cell.settling = Math.max(0, cell.settling - dt);
      cell.heading += dt * (0.65 + 0.45 * Math.sin(time * 2 + cell.phase));
      [cell.x, cell.y] = insideDish(cell.x + Math.cos(cell.heading) * dt * 0.065,
                                   cell.y + Math.sin(cell.heading) * dt * 0.065, DISH_EDGE - cell.size * 2);
      return;
    }
    if (cell.contraction > 0.35) return;
    const mouthX = cell.x + Math.cos(cell.heading) * cell.size * 0.62;
    const mouthY = cell.y + Math.sin(cell.heading) * cell.size * 0.62;
    for (let i = food.length - 1; i >= 0; i--) {
      const particle = food[i];
      const dx = mouthX - particle.x;
      const dy = mouthY - particle.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 0.014 && cell.energy < 1.26) {
        food.splice(i, 1);
        cell.energy += 0.10;
      } else if (distance < 0.18 && distance > 0.014) {
        const pull = dt * (1.45 - distance * 5);
        [particle.x, particle.y] = insideDish(particle.x + (dx - dy * 0.55) * pull,
                                             particle.y + (dy + dx * 0.55) * pull);
      }
    }
    if (cell.energy > 0.45) {
      cell.size = Math.min(MATURE_SIZE[cell.kind], cell.size + 0.00072 * dt);
      if (cell.size >= MATURE_SIZE[cell.kind] && cell.energy >= 0.8 && cells.length < CELL_LIMIT) {
        cell.split = 0.001;
      }
    }
  }

  function absorb(x, y, radius, limit) {
    let count = 0;
    for (let i = food.length - 1; i >= 0 && count < limit; i--) {
      if ((food[i].x - x) ** 2 + (food[i].y - y) ** 2 < radius ** 2) {
        food.splice(i, 1);
        count++;
      }
    }
    return count;
  }

  function growHypha(cell, dt) {
    if (!cell.activeTip) return;
    const dx = Math.cos(cell.heading);
    const dy = Math.sin(cell.heading);
    const tipX = cell.x + dx * cell.extension * cell.size;
    const tipY = cell.y + dy * cell.extension * cell.size;
    cell.energy = Math.min(1.3, cell.energy + absorb(tipX, tipY, 0.12, 3) * 0.12);
    if (cell.energy <= 0 || Math.hypot(tipX, tipY) > DISH_EDGE - 0.035) return;
    cell.extension = Math.min(1.45, cell.extension + dt * 0.39);
    cell.energy = Math.max(0, cell.energy - dt * 0.027);
    if (cell.extension < 1.45 || cells.length >= CELL_LIMIT) return;
    cell.activeTip = false;
    const endX = cell.x + dx * cell.extension * cell.size;
    const endY = cell.y + dy * cell.extension * cell.size;
    const remaining = cell.energy;
    if (addCell(endX,endY,NEUROSPORA,cell.size,remaining * 0.62)) {
      cells.at(-1).heading = cell.heading + (random() - 0.5) * 0.46;
    }
    if (remaining > 0.14 && random() < 0.82 &&
        addCell(endX - dx * 0.012,endY - dy * 0.012,NEUROSPORA,cell.size,remaining * 0.38)) {
      cells.at(-1).heading = cell.heading + (random() < 0.5 ? -1 : 1) * (0.50 + random() * 0.48);
    }
  }

  function tendWaterBear(bear, dt) {
    if (bear.eggAge !== undefined) {
      bear.eggAge += dt;
      if (bear.eggAge < TARDIGRADE_INCUBATION) return;
      if (cells.length + 2 > CELL_LIMIT) return;
      const juvenileSize = TARDIGRADE_ADULT * 0.46;
      for (let i = 0; i < 2; i++) {
        const angle = bear.heading + (i ? -1 : 1) * 1.8;
        addCell(bear.x + Math.cos(angle) * 0.045, bear.y + Math.sin(angle) * 0.045,
                TARDIGRADE,juvenileSize,0.42);
        cells.at(-1).heading = angle;
      }
      bear.eggAge = undefined;
      bear.size = juvenileSize;
      bear.energy = 0.42;
      bear.stride = 0;
      hatches += 3;
      return;
    }

    bear.energy = Math.max(0,bear.energy - dt * 0.005);
    bear.fade = Math.min(1,Math.max(0,bear.fade + dt * (bear.energy > 0 ? 0.26 : -0.035)));
    if (bear.molt > 0) {
      bear.molt = Math.max(0,bear.molt-dt);
      if (bear.molt === 0 && addCell(bear.x,bear.y,TARDIGRADE,bear.size,0)) {
        const clutch = cells.at(-1);
        clutch.eggAge = 0;
        clutch.heading = bear.heading;
        clutches++;
        bear.nextClutch = time + TARDIGRADE_CLUTCH_INTERVAL;
        bear.energy = 0.48;
      }
      return;
    }

    const mouthX = bear.x + Math.cos(bear.heading) * bear.size * 0.56;
    const mouthY = bear.y + Math.sin(bear.heading) * bear.size * 0.56;
    let target;
    let distanceToFood = 0.27 ** 2;
    for (const particle of food) {
      const distance = (particle.x-mouthX)**2 + (particle.y-mouthY)**2;
      if (distance < distanceToFood) {
        distanceToFood = distance;
        target = particle;
      }
    }
    const feeding = distanceToFood < 0.031 ** 2 && bear.energy < 1.26;
    if (feeding) bear.energy = Math.min(1.3,bear.energy + absorb(mouthX,mouthY,0.031,2)*0.073);
    bear.extension = Math.max(0,Math.min(1,bear.extension + dt*(feeding ? 3 : -0.27)));
    if (bear.energy > 0.49 && bear.size < TARDIGRADE_ADULT) {
      bear.size = Math.min(TARDIGRADE_ADULT,bear.size + dt * 0.0015);
      bear.energy -= dt * 0.007;
    } else if (bear.energy >= 1.13 && bear.size >= TARDIGRADE_ADULT &&
               time >= (bear.nextClutch ?? 0) && cells.length < CELL_LIMIT) {
      bear.molt = 2.4;
      return;
    }

    const edge = DISH_EDGE - bear.size;
    let desired = target ? Math.atan2(target.y-bear.y,target.x-bear.x)
                         : bear.heading + Math.sin(time*0.49+bear.phase)*0.28;
    if (Math.hypot(bear.x,bear.y) > edge - 0.035) desired = Math.atan2(-bear.y,-bear.x);
    const turn = desired - bear.heading;
    bear.heading += Math.atan2(Math.sin(turn),Math.cos(turn)) * Math.min(1,dt*1.25);
    bear.stride = (bear.stride + dt * (feeding ? 0.14 : 1.35)) % 1;
    const stance = 0.72 + 0.28 * Math.sin(bear.stride * Math.PI * 4);
    const speed = (feeding ? 0.005 : 0.035) * stance * dt;
    [bear.x,bear.y] = insideDish(bear.x + Math.cos(bear.heading)*speed,
                                 bear.y + Math.sin(bear.heading)*speed,edge);
  }

  function tendAdditionalCulture(cell, dt) {
    const isVolvox = cell.kind === VOLVOX;
    const isRotifer = cell.kind === ROTIFER;
    if (cell.split > 0) {
      cell.split += dt / (isVolvox ? 7 : 4);
      if (cell.split < 1) return;
      const count = isVolvox ? 3 : 1;
      if (cells.length + count <= CELL_LIMIT) {
        const size = cell.size * (isVolvox ? 0.51 : 0.53);
        for (let i = 0; i < count; i++) {
          const angle = cell.heading + 2 * Math.PI * i / count;
          addCell(cell.x + Math.cos(angle) * cell.size * 0.81,
                  cell.y + Math.sin(angle) * cell.size * 0.81,cell.kind,size,0.43);
          cells.at(-1).heading = angle;
        }
        if (isVolvox) cell.fade = 0;
        cell.energy = 0.37;
        divisions++;
      }
      cell.split = 0;
      return;
    }

    if (isVolvox) {
      cell.energy += dt * (illuminated ? 0.024 : -0.010);
    } else {
      const reach = isRotifer ? cell.size * 0.64 : 0;
      const mouthX = cell.x + Math.cos(cell.heading) * reach;
      const mouthY = cell.y + Math.sin(cell.heading) * reach;
      const radius = isRotifer ? 0.15 : cell.size * 2.15;
      let nearby = false;
      for (let i = food.length-1; i >= 0; i--) {
        const particle = food[i];
        const dx = mouthX - particle.x;
        const dy = mouthY - particle.y;
        const distance = Math.hypot(dx,dy);
        if (distance >= radius) continue;
        nearby = true;
        if (distance < (isRotifer ? 0.018 : cell.size * 0.51) && cell.energy < 1.24) {
          food.splice(i,1);
          cell.energy += 0.095;
        } else {
          const twist = isRotifer ? 0.54 : 0.11;
          [particle.x,particle.y] = insideDish(particle.x + (dx - dy * twist) * dt * 1.22,
                                               particle.y + (dy + dx * twist) * dt * 1.22);
        }
      }
      cell.extension = Math.max(0,Math.min(1,cell.extension + dt * (nearby ? 2 : -0.60)));
      cell.energy -= dt * 0.007;
    }

    cell.energy = Math.max(0, Math.min(1.3,cell.energy));
    if (cell.energy > 0.44) {
      cell.size = Math.min(MATURE_SIZE[cell.kind],cell.size + dt * (isVolvox ? 0.00092 : 0.00082));
      const available = CELL_LIMIT - cells.length;
      if (cell.size >= MATURE_SIZE[cell.kind] && cell.energy > 0.84 && available >= (isVolvox ? 3 : 1)) {
        cell.split = 0.001;
        return;
      }
    }

    const speed = isVolvox ? 0.055 : isRotifer ? 0.028 * (1-cell.extension) : 0.006;
    cell.stream += dt * (isVolvox ? 0.82 : 0.45);
    cell.heading += dt * (0.25 + 0.66 * Math.sin(time*0.68+cell.phase));
    const edge = DISH_EDGE - cell.size * (cell.kind === FORAM ? 1.5 : 1);
    const nextX = cell.x + dt * speed * Math.cos(cell.heading);
    const nextY = cell.y + dt * speed * Math.sin(cell.heading);
    if (Math.hypot(nextX,nextY) > edge) cell.heading += 1.3;
    [cell.x,cell.y] = insideDish(nextX,nextY,edge);
  }

  function tendNewSpecies(cell, dt) {
    if (cell.kind === NEUROSPORA) {
      growHypha(cell, dt);
      return true;
    }
    if (cell.kind === DICTYOSTELIUM) {
      if (cell.energy > 0.22 || cell.split || cell.meal) return false;
      const radius = Math.hypot(cell.x + 0.11,cell.y - 0.06);
      if (food.some((particle) => Math.hypot(particle.x-cell.x,particle.y-cell.y)<0.20)) return false;
      if (radius > 0.045) {
        const turn = Math.atan2(0.06-cell.y,-0.11-cell.x)-cell.heading;
        cell.heading += Math.atan2(Math.sin(turn),Math.cos(turn)) * Math.min(1,dt*4);
        const pulse = 0.45 + 0.55 * Math.cos(radius * 17 - time * 2.7) ** 6;
        cell.x += dt * 0.029 * pulse * Math.cos(cell.heading);
        cell.y += dt * 0.029 * pulse * Math.sin(cell.heading);
        cell.extension = pulse;
        cell.stream += dt * pulse;
      }
      return true;
    }

    if (cell.split > 0) {
      cell.split += dt / DIVISION_TIME;
      if (cell.split < 1) return true;
      const copies = cell.kind === CHLAMYDOMONAS ? 4 : 2;
      if (cells.length + copies - 1 <= CELL_LIMIT) {
        const radius = cell.size * (cell.kind === YEAST ? 0.99 : 0.56);
        const daughterSize = cell.kind === YEAST ? cell.size * 0.63 : cell.size / Math.sqrt(copies);
        for (let i = 1; i < copies; i++) {
          const angle = cell.heading + (i - 1) * 2 * Math.PI / copies;
          addCell(cell.x + radius*Math.cos(angle),cell.y + radius*Math.sin(angle),cell.kind,daughterSize,0.42);
        }
        if (cell.kind !== YEAST) {
          cell.size = daughterSize;
          [cell.x,cell.y] = insideDish(cell.x-radius*Math.cos(cell.heading),cell.y-radius*Math.sin(cell.heading),DISH_EDGE-cell.size);
        }
        cell.energy = 0.40;
        divisions++;
      }
      cell.split = 0;
      return true;
    }

    if (cell.kind === YEAST) {
      cell.energy += absorb(cell.x, cell.y, 0.095, cell.energy < 1.12 ? 2 : 0) * 0.11 - dt * 0.008;
    } else {
      cell.energy += dt * (illuminated ? 0.023 : -0.010);
      const isDiatom = cell.kind === NAVICULA;
      const speed = isDiatom ? 0.031 * Math.cos(time * 0.56 + cell.phase)
                             : 0.105 + 0.019 * Math.sin(time * 18 + cell.phase);
      cell.heading += dt * (isDiatom ? 0.065 : 0.62 + 0.46 * Math.sin(time * 2 + cell.phase));
      const edge = DISH_EDGE - cell.size;
      const nextX = cell.x + dt * speed * Math.cos(cell.heading);
      const nextY = cell.y + dt * speed * Math.sin(cell.heading);
      if (Math.hypot(nextX,nextY) > edge) cell.heading += Math.PI * 0.72;
      [cell.x,cell.y] = insideDish(nextX,nextY,edge);
    }
    cell.energy = Math.max(0, Math.min(1.3,cell.energy));
    if (cell.energy > 0.43) {
      cell.size = Math.min(MATURE_SIZE[cell.kind],cell.size + 0.0007 * dt);
      if (cell.size >= MATURE_SIZE[cell.kind] && cell.energy > 0.83 && cells.length < CELL_LIMIT) {
        cell.split = 0.001;
      }
    }
    return true;
  }

  addCell(-0.2, 0.10);
  if (kind === DICTYOSTELIUM) {
    for (let i = 0; i < 17; i++) {
      const angle = 2 * Math.PI * i / 17;
      const radius = 0.22 + random() * 0.34;
      addCell(-0.11 + radius * Math.cos(angle),0.06 + radius * Math.sin(angle),kind);
    }
  }
  return {
    cells, food, addCell, addFood,
    set illuminated(value) { illuminated = value; },
    disturb(x, y) {
      for (const cell of cells) {
        if ((cell.kind === STENTOR || cell.kind === VORTICELLA) && !cell.settling && Math.hypot(x - cell.x, y - cell.y) < 0.18) {
          cell.contraction = 1;
        }
      }
    },
    get time() { return time; },
    get divisions() { return divisions; },
    get clutches() { return clutches; },
    get hatches() { return hatches; },
    step(dt) {
      time += dt;
      const count = cells.length;
      for (let i = 0; i < count; i++) tendCell(cells[i], dt, count);
      for (let i = cells.length - 1; i >= 0; i--) {
        if (cells[i].fade === 0) cells.splice(i, 1);
      }
    },
  };
}
