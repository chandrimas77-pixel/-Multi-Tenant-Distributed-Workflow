import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateGraph, wouldCreateCycle, findCycle, topologicalOrder } from '../src/graph/validate.js';

const n = (id, type, data = {}) => ({ id, type, data });
const e = (source, target, sourceHandle) => ({ id: `${source}-${target}-${sourceHandle || ''}`, source, target, sourceHandle });

const good = () => ({
  nodes: [
    n('s', 'start'),
    n('t1', 'task', { label: 'Check order', action: 'http' }),
    n('c', 'condition', { expression: 'amount > 100' }),
    n('t2', 'task', { label: 'Manual approval', action: 'email' }),
    n('t3', 'task', { label: 'Auto approve', action: 'script' }),
    n('end', 'end'),
  ],
  edges: [e('s', 't1'), e('t1', 'c'), e('c', 't2', 'true'), e('c', 't3', 'false'), e('t2', 'end'), e('t3', 'end')],
});

test('a correct workflow with a branch is valid and gets a run order', () => {
  const { nodes, edges } = good();
  const r = validateGraph(nodes, edges);
  assert.equal(r.valid, true);
  assert.equal(r.order[0], 's');
  assert.equal(r.order.at(-1), 'end');
});

test('condition without a FALSE path is invalid', () => {
  const { nodes, edges } = good();
  const r = validateGraph(nodes, edges.filter((x) => x.sourceHandle !== 'false'));
  assert.equal(r.valid, false);
  assert.ok(r.byNode.c.includes('Missing the FALSE path'));
  assert.ok(r.byNode.t3.includes('Not connected to Start'));
});

test('condition without a rule and task without a name are invalid', () => {
  const { nodes, edges } = good();
  nodes.find((x) => x.id === 'c').data.expression = '  ';
  nodes.find((x) => x.id === 't1').data.label = '';
  const r = validateGraph(nodes, edges);
  assert.ok(r.byNode.c.includes('Condition needs a rule'));
  assert.ok(r.byNode.t1.includes('Task needs a name'));
});

test('loop is detected', () => {
  const { nodes, edges } = good();
  edges.push(e('t2', 't1')); // goes back
  assert.ok(findCycle(nodes, edges));
  const r = validateGraph(nodes, edges);
  assert.equal(r.valid, false);
  assert.ok(r.byNode.t1.includes('This step is part of a loop'));
  assert.equal(topologicalOrder(nodes, edges), null);
});

test('wouldCreateCycle blocks loops and self-links before they are drawn', () => {
  const { edges } = good();
  assert.equal(wouldCreateCycle(edges, 't2', 't1'), true);  // back to earlier step
  assert.equal(wouldCreateCycle(edges, 't1', 't1'), true);  // self link
  assert.equal(wouldCreateCycle(edges, 't3', 'end'), false); // normal forward arrow
});

test('two Start nodes, unreachable node and missing End are reported', () => {
  const r = validateGraph([n('a', 'start'), n('b', 'start'), n('x', 'task', { label: 'x', action: 'http' })], []);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((x) => x.message === 'Add at least one End step'));
  assert.ok(r.byNode.a.includes('Only one Start is allowed'));
});

test('Start with incoming arrow and End with outgoing arrow are invalid', () => {
  const nodes = [n('s', 'start'), n('t', 'task', { label: 't', action: 'http' }), n('end', 'end')];
  const r = validateGraph(nodes, [e('s', 't'), e('t', 'end'), e('t', 's'), e('end', 't')]);
  assert.ok(r.byNode.s.includes('Nothing can lead into Start'));
  assert.ok(r.byNode.end.includes('End cannot lead anywhere'));
});
