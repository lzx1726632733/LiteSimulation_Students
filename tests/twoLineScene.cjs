// 上方产线从输入1经加工站3分支，在加工站4汇合后分别通向输出1、输出2。
// 下方产线从输入2到加工站5，经两个路径节点分向加工站6至9。
module.exports = function twoLineScene() {
  const model = [];
  function control(id, type, name, index, x, y, extra = {}) {
    model.push({id, type, name, index, x, y, width: 3, height: 3, ...extra});
  }
  for (const n of [1, 2]) {
    const ports = n === 1 ? {conveyorPortsEnabled: true} : {agvPortsEnabled: true};
    control('in' + n, 'systemInput', '输入', n, n === 1 ? 14 : 0, n === 1 ? 30 : 3,
      {...ports, inputRuleRows: [{partType: 'Part' + n, relativeWeight: 100}]});
    control('out' + n, 'systemOutput', '输出', n, n === 1 ? 58 : 53, n === 1 ? 30 : 9, ports);
  }
  const stations = [[31, 36], [31, 24], [23, 30], [43, 30], [8, 4], [22, 12], [24, -2], [33, -2], [32, 12]];
  stations.forEach(([x, y], i) => control('s' + (i + 1), 'parallelWorkstation', '加工站', i + 1, x, y,
    {conveyorPortsEnabled: i < 4, agvPortsEnabled: i >= 3}));
  model.push({id: 'j1', type: 'node', stationType: 'junction', x: 24, y: 5},
    {id: 'j2', type: 'node', stationType: 'junction', x: 32, y: 5});
  function belt(fromId, toId) {
    model.push({id: fromId + toId, type: 'connectionLine', fromId, toId});
  }
  function path(fromId, toId, via = []) {
    const [from, to] = [fromId, toId].map(id => model.find(item => item.id === id));
    model.push({id: fromId + toId, type: 'AGVpath', fromId, toId, travelDirection: 'forward',
      fromPort: from.type === 'node' ? undefined : 'agvUnloadPoint',
      toPort: to.type === 'node' ? undefined : 'agvLoadPoint',
      nodes: [from, ...via, to].map(({x, y}) => ({x, y}))});
  }
  belt('in1', 's3');
  belt('s3', 's1');
  belt('s1', 's4');
  belt('s4', 'out1');
  belt('s3', 's2');
  belt('s2', 's4');
  path('s4', 'out2', [{x: 53, y: -2}]);
  path('s5', 'j1');
  path('j1', 'j2');
  path('j1', 's6');
  path('j1', 's7', [{x: 19, y: -3}, {x: 22, y: -9}]);
  path('j2', 's9');
  path('j2', 's8', [{x: 42, y: 2}, {x: 36, y: -9}]);
  path('in2', 's5', [{x: 6, y: -3}]);
  return model;
};
