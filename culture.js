export const CELL_LIMIT = 72;
export const FOOD_LIMIT = 520;
const DISH_EDGE = 0.875;
const START_SIZE = 0.056;
const MATURE_SIZE = 0.113;
const DIVISION_TIME = 2.4;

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

export function createCulture(seed = 27) {
  const random = randomGenerator(seed);
  const cells = [];
  const food = [];
  let time = 0;
  let divisions = 0;

  function addCell(x, y, size = START_SIZE, energy = 0.37) {
    if (cells.length >= CELL_LIMIT) return false;
    const [px, py] = insideDish(x, y, DISH_EDGE - size);
    cells.push({
      x: px, y: py, size, energy, heading: random() * Math.PI * 2,
      phase: random() * 100, split: 0, fade: 1,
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
    if (cell.split > 0) {
      cell.split += dt / DIVISION_TIME;
      if (cell.split < 1) return;
      const offsetX = Math.cos(cell.heading) * cell.size * 0.52;
      const offsetY = Math.sin(cell.heading) * cell.size * 0.52;
      const daughterSize = cell.size * Math.SQRT1_2;
      cell.split = 0;
      if (!addCell(cell.x + offsetX, cell.y + offsetY, daughterSize, 0.46)) return;
      [cell.x, cell.y] = insideDish(cell.x - offsetX, cell.y - offsetY, DISH_EDGE - daughterSize);
      cell.size = daughterSize;
      cell.energy = 0.46;
      cell.heading += Math.PI;
      divisions++;
      return;
    }

    cell.energy = Math.max(0, cell.energy - dt * 0.012);
    let target;
    let nearest = 0.32 ** 2;
    for (let i = food.length - 1; i >= 0; i--) {
      const particle = food[i];
      const distance = (particle.x - cell.x) ** 2 + (particle.y - cell.y) ** 2;
      if (distance < (cell.size * 0.54 + 0.006) ** 2) {
        food[i] = food[food.length - 1];
        food.pop();
        cell.energy = Math.min(1.3, cell.energy + 0.045);
      } else if (distance < nearest) {
        target = particle;
        nearest = distance;
      }
    }

    if (cell.energy > 0.39 && cell.size < MATURE_SIZE) {
      const growth = Math.min(MATURE_SIZE - cell.size, dt * 0.006 * Math.min(1, (cell.energy - 0.35) * 2.6));
      cell.size += growth;
      cell.energy -= growth * 3.2;
    }
    cell.fade = Math.min(1, Math.max(0, cell.fade + dt * (cell.energy > 0 ? 0.28 : -0.07)));
    if (cell.size >= MATURE_SIZE && cell.energy >= 0.80 && cells.length < CELL_LIMIT) {
      cell.split = 0.001;
      return;
    }

    if (target) {
      const turn = Math.atan2(target.y - cell.y, target.x - cell.x) - cell.heading;
      cell.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 2.6);
    } else {
      cell.heading += (Math.sin(time * 0.45 + cell.phase) * 0.7 + 0.10) * dt;
    }
    const speed = target ? 0.033 : 0.008;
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

  addCell(-0.2, 0.10);
  return {
    cells, food, addCell, addFood,
    get time() { return time; },
    get divisions() { return divisions; },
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
