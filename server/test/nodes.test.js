const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseNodeInfo, groupByInstance } = require('../nodes');

const LABELS = parseNodeInfo(
  JSON.stringify({
    '192.168.0.119': { name: 'MSi Server', cpuLabel: 'i7-8750H CPU', memLabel: '16Gi RAM' },
    '192.168.0.207': { name: 'Dell OptiPlex', cpuLabel: 'i5-7600T CPU', memLabel: '16Gi RAM' },
  }),
);

const cpu = (instance, value) => ({ metric: { instance }, value: [0, String(value)] });

test('labelled nodes get their name, CPU and RAM labels', () => {
  const nodes = groupByInstance([cpu('192.168.0.207:9100', 3.5)], [cpu('192.168.0.207:9100', 40)], LABELS);
  assert.deepEqual(nodes, [
    { instance: 'Dell OptiPlex', name: 'Dell OptiPlex', cpuLabel: 'i5-7600T CPU', memLabel: '16Gi RAM', cpu: 3.5, memory: 40 },
  ]);
});

test('an unlabelled node never publishes its IP', () => {
  const nodes = groupByInstance(
    [cpu('192.168.0.119:9100', 1), cpu('192.168.0.250:9100', 2), cpu('10.0.0.9:9100', 3)],
    [],
    LABELS,
  );
  const json = JSON.stringify(nodes);
  assert.doesNotMatch(json, /192\.168\.0\.250|10\.0\.0\.9/);
  // Generic, unique names so the frontend still has a stable key per node.
  assert.deepEqual(
    nodes.map((n) => n.name),
    ['MSi Server', 'Node 1', 'Node 2'],
  );
  assert.equal(new Set(nodes.map((n) => n.instance)).size, 3);
});

test('bad NODE_LABELS_JSON falls back to no labels', () => {
  assert.deepEqual(parseNodeInfo('{not json'), {});
  assert.deepEqual(parseNodeInfo(undefined), {});
});
