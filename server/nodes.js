// Prometheus node metrics -> the per-node list the website shows (CPU / RAM gauges).
// Node names come from NODE_LABELS_JSON ({ "<ip>": { name, cpuLabel, memLabel } }).
// LAN addresses are never published: unlabelled nodes become "Node 1", "Node 2", ...

function parseNodeInfo(value) {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    console.warn('NODE_LABELS_JSON is invalid JSON; using fallback labels.');
    return {};
  }
}

function groupByInstance(cpuResults, memResults, labels) {
  const nodes = new Map();
  let unlabelled = 0;

  const nodeFor = (instance) => {
    if (!nodes.has(instance)) {
      const ip = instance?.split(':')[0];
      const info = labels[ip] ?? { name: `Node ${(unlabelled += 1)}`, cpuLabel: 'CPU', memLabel: 'RAM' };
      // The display name doubles as the stable key, so the address itself never leaves.
      nodes.set(instance, { instance: info.name, name: info.name, cpuLabel: info.cpuLabel, memLabel: info.memLabel });
    }
    return nodes.get(instance);
  };

  for (const item of cpuResults) nodeFor(item.metric.instance).cpu = parseFloat(item.value[1]);
  for (const item of memResults) nodeFor(item.metric.instance).memory = parseFloat(item.value[1]);

  return [...nodes.values()].sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { parseNodeInfo, groupByInstance };
