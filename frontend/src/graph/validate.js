// Pure functions (no React) so they are easy to test and can be reused by the backend later.
// An "edge" looks like: { id, source, target, sourceHandle }  (sourceHandle is 'true' / 'false' for Condition nodes)

const adjacency = (edges) => {
  const map = new Map();
  for (const e of edges) {
    if (!map.has(e.source)) map.set(e.source, []);
    map.get(e.source).push(e.target);
  }
  return map;
};

// LOOP DETECTION 1: would this NEW arrow create a loop?
// A loop appears if we can already walk from the arrow's target back to its source.
export function wouldCreateCycle(edges, source, target) {
  if (source === target) return true;
  const next = adjacency(edges);
  const seen = new Set([target]);
  const stack = [target];
  while (stack.length) {
    const n = stack.pop();
    if (n === source) return true;
    for (const m of next.get(n) || []) {
      if (!seen.has(m)) { seen.add(m); stack.push(m); }
    }
  }
  return false;
}

// LOOP DETECTION 2: check the whole graph. Returns the ids of nodes in one loop, or null.
export function findCycle(nodes, edges) {
  const next = adjacency(edges);
  const state = new Map(); // undefined = not visited, 1 = visiting, 2 = done
  const path = [];
  let found = null;

  const visit = (id) => {
    state.set(id, 1);
    path.push(id);
    for (const m of next.get(id) || []) {
      if (found) return;
      if (state.get(m) === 1) { found = path.slice(path.indexOf(m)); return; }
      if (!state.get(m)) visit(m);
    }
    path.pop();
    state.set(id, 2);
  };

  for (const n of nodes) {
    if (!state.get(n.id)) visit(n.id);
    if (found) break;
  }
  return found;
}

// Run order: every step comes after the steps that lead into it (Kahn's algorithm).
export function topologicalOrder(nodes, edges) {
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  const next = adjacency(edges);
  for (const e of edges) indeg.set(e.target, (indeg.get(e.target) || 0) + 1);
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const m of next.get(id) || []) {
      indeg.set(m, indeg.get(m) - 1);
      if (indeg.get(m) === 0) queue.push(m);
    }
  }
  return order.length === nodes.length ? order : null;
}

const hasText = (v) => typeof v === 'string' && v.trim().length > 0;

// NODE VALIDATION: returns { valid, errors, byNode, order }
export function validateGraph(nodes, edges) {
  const errors = [];
  const byNode = {};
  const add = (nodeId, message) => {
    errors.push({ nodeId, message });
    if (nodeId) (byNode[nodeId] ||= []).push(message);
  };

  const ids = new Set(nodes.map((n) => n.id));
  const out = new Map(nodes.map((n) => [n.id, []]));
  const inn = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) { add(null, 'An arrow points to a step that does not exist'); continue; }
    out.get(e.source).push(e);
    inn.get(e.target).push(e);
  }

  const starts = nodes.filter((n) => n.type === 'start');
  const ends = nodes.filter((n) => n.type === 'end');
  if (starts.length === 0) add(null, 'Add a Start step');
  if (starts.length > 1) starts.forEach((n) => add(n.id, 'Only one Start is allowed'));
  if (ends.length === 0) add(null, 'Add at least one End step');

  for (const n of nodes) {
    const o = out.get(n.id);
    const i = inn.get(n.id);
    const d = n.data || {};

    if (n.type === 'task') {
      if (!hasText(d.label)) add(n.id, 'Task needs a name');
      if (!hasText(d.action)) add(n.id, 'Task needs an action');
    }
    if (n.type === 'condition') {
      if (!hasText(d.expression)) add(n.id, 'Condition needs a rule');
      const branches = o.map((e) => e.sourceHandle);
      if (!branches.includes('true')) add(n.id, 'Missing the TRUE path');
      if (!branches.includes('false')) add(n.id, 'Missing the FALSE path');
      for (const b of ['true', 'false']) {
        if (branches.filter((x) => x === b).length > 1) add(n.id, `The ${b.toUpperCase()} path can have only one arrow`);
      }
    }
    if (n.type === 'start' && i.length) add(n.id, 'Nothing can lead into Start');
    if (n.type === 'end' && o.length) add(n.id, 'End cannot lead anywhere');
    if ((n.type === 'start' || n.type === 'task') && o.length === 0) add(n.id, 'Dead end: connect it to the next step');

    const seen = new Set();
    for (const e of o) {
      const key = `${e.sourceHandle || ''}>${e.target}`;
      if (seen.has(key)) add(n.id, 'Duplicate arrow');
      seen.add(key);
    }
  }

  const cycle = findCycle(nodes, edges);
  if (cycle) {
    add(null, 'Loop found: a workflow cannot go back to an earlier step');
    cycle.forEach((id) => add(id, 'This step is part of a loop'));
  }

  if (starts.length === 1) {
    const next = adjacency(edges);
    const reached = new Set([starts[0].id]);
    const stack = [starts[0].id];
    while (stack.length) {
      for (const m of next.get(stack.pop()) || []) {
        if (!reached.has(m)) { reached.add(m); stack.push(m); }
      }
    }
    nodes.forEach((n) => { if (!reached.has(n.id)) add(n.id, 'Not connected to Start'); });
  }

  const valid = errors.length === 0;
  return { valid, errors, byNode, order: valid ? topologicalOrder(nodes, edges) : null };
}
