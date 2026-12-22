const assert = require('node:assert/strict');
const {test} = require('node:test');
const {h} = require('vue');
const {renderToString} = require('vue/server-renderer');

test('all placed controls render the same property groups and editors in both views', async () => {
  const {createServer} = await import('vite');
  const {default: vue} = await import('@vitejs/plugin-vue');
  const server = await createServer({
    configFile: false, plugins: [vue()],
    server: {middlewareMode: true, hmr: false}, optimizeDeps: {noDiscovery: true},
  });
  const previousWindow = global.window;
  try {
    const {default: panel} = await server.ssrLoadModule('/src/components/PropertyPanel.vue');
    const {default: dialog} = await server.ssrLoadModule('/src/components/ComponentPropertiesDialog.vue');
    const {getPropertyDefinition} = await server.ssrLoadModule('/src/config/properties/index.js');
    const {menuControls} = await server.ssrLoadModule('/src/config/controlMenuData.js');
    const {createAgvRow} = await server.ssrLoadModule('/src/utils/agvConfiguration.js');
    global.window = {innerWidth: 1440, innerHeight: 900};
    const editors = html => html.match(/<(input|select|table)\b/g) ?? [];
    const controls = Object.values(menuControls).flat();
    controls.push({...controls.find(control => control.type === 'node'), stationType: 'elevator', liftTime: 8.25});
    for (const control of controls) {
      const {type} = control;
      if (type === 'select') continue;
      const item = {...control, id: 's', x: 1, y: 2, width: 2, height: 3, index: 1, nodes: [{x: 0, y: 0}, {x: 2, y: 3}]};
      if (type === 'AGVconfiguration') {
        const {loadTime, unloadTime, emptyAcceleration, loadedAcceleration, ...legacyRow} = createAgvRow();
        item.agvRows = [legacyRow];
      }
      const sidebar = await renderToString(h(panel, {selectedItem: item, placedComponents: [item]}));
      const context = {};
      const content = await renderToString(h(dialog, {item, placedComponents: [item], applyDraft: () => ({})}), context);
      const popup = content + Object.values(context.teleports ?? {}).join('');
      if (menuControls.obstacle.some(tool => tool.type === type)) {
        assert.doesNotMatch(sidebar + popup, /控件形状/);
      }
      if (type === 'AGVconfiguration' || type === 'processSheet') {
        const definition = getPropertyDefinition(type);
        for (const groups of [definition.panelGroups, definition.groups]) {
          assert.equal(groups.at(-1).label, '基本信息');
        }
        for (const html of [sidebar, popup]) {
          for (const label of ['名称', '类型', '阴影颜色', '水平尺寸', '垂直尺寸', 'X 坐标', 'Y 坐标']) {
            assert.ok(html.includes(label), type + ' ' + label);
          }
        }
      }
      if (type === 'AGVconfiguration') {
        assert.match(sidebar, /编辑 AGV 系统/);
        for (const label of ['AGV配置清单', '停靠站点配置']) assert.ok(popup.includes(label));
        assert.doesNotMatch(popup, /AGV运行路线|站点列表|线段列表|AGV起始站点/);
        assert.equal(popup.match(/删除行/g)?.length, 1);
        assert.match(popup, /增加行<\/button>\s*<button[^>]*>删除行<\/button>.*<table aria-label="AGV配置清单"/s);
        const {default: fleet} = await server.ssrLoadModule('/src/components/AgvFleetProperties.vue');
        const emptyFleet = await renderToString(h(fleet, {item: {...item, agvRows: []}, components: []}));
        assert.match(emptyFleet, /<td[^>]*colspan="13"[^>]*>暂无 AGV 配置<\/td>/);
        const numericHeaders = [...popup.matchAll(/<span[^>]*>([^<]+)<\/span>\s*<span class="column-unit"[^>]*>([^<]+)<\/span>/g)];
        assert.deepEqual(numericHeaders.map(([, label, unit]) => label + unit), [
          'AGV长(m)', 'AGV宽(m)', 'AGV空载速度(m/s)', 'AGV负载速度(m/s)', '空载加速度(m/s²)', '负载加速度(m/s²)',
        ]);
        assert.match(popup, /<input[^>]*value="0\.9"[^>]*aria-label="第 1 行 AGV长（m）"/);
        assert.match(popup, /<input[^>]*value="0\.7"[^>]*aria-label="第 1 行 AGV宽（m）"/);
        for (const label of ['空载加速度', '负载加速度']) {
          const acceleration = popup.match(new RegExp(`<input[^>]*aria-label="第 1 行 ${label}（m/s²）"[^>]*>`))?.[0];
          assert.match(acceleration, /min="0"/);
          assert.match(acceleration, /value="0"/);
        }
        assert.equal(item.name, 'AGV系统');
        assert.doesNotMatch(sidebar + popup, /AGV系统1/);
        const {getComponentLabel} = await server.ssrLoadModule('/src/utils/componentLabel.js');
        assert.equal(getComponentLabel(item), 'AGV系统');
        assert.equal(getComponentLabel({...item, displayName: '运输系统'}), '运输系统');
        const rows = [];
        for (let i = 0; i < 3; i++) rows.push(createAgvRow('', rows));
        assert.deepEqual(rows.map(row => row.agvType), ['AGV1', 'AGV2', 'AGV3']);
        rows.splice(1, 1);
        assert.equal(createAgvRow('', rows).agvType, 'AGV2');
        const {default: parking} = await server.ssrLoadModule('/src/components/AgvParkingProperties.vue');
        const station = {id: 'p', type: 'node', stationType: 'parking', name: '停靠站点', index: 1};
        const html = await renderToString(h(parking, {item, components: [station,
          {...station, id: 'c', stationType: 'charging', name: '充电站点'}]}));
        assert.match(popup, /<input[^>]*type="number"[^>]*min="1"[^>]*aria-label="第 1 行 AGV数量"/);
        assert.match(html, /AGV1.*0\.9×0\.7 m.*1\/1 m\/s.*m\/s²/);
        assert.doesNotMatch(html, /需要调换车辆|已分配/);
        assert.match(html, /停靠站点1/);
        assert.doesNotMatch(html, /充电站点1/);
        const count = html.match(/<input[^>]*aria-label="第 1 行 AGV数量"[^>]*>/)?.[0];
        assert.match(count, /type="text"/);
        assert.match(count, /value="1"/);
        assert.match(count, /\breadonly\b/);
        for (const label of ['装载时间', '卸载时间']) {
          assert.match(popup, new RegExp(`<th[^>]*colspan="2"[^>]*>\\s*${label}\\s*</th>`));
          const select = popup.match(new RegExp(`<select[^>]*aria-label="第 1 行 ${label}类型"[^>]*>[\\s\\S]*?</select>`))?.[0];
          assert.match(select, /^<select\b[^>]*value="constant"/);
          assert.match(select, /value="triangular"[^>]*>三角分布/);
          const input = popup.match(new RegExp(`<input[^>]*aria-label="第 1 行 ${label}参数"[^>]*>`))?.[0];
          assert.match(input, /min="0"/);
          assert.match(input, /value="0"/);
        }
        continue;
      }
      if (type === 'processSheet') {
        assert.equal(item.name, '工序流转');
        assert.match(sidebar, /<button[^>]*>工序流转配置<\/button>/);
        assert.match(popup, /工件类型/);
        assert.match(popup, /分配规则/);
        for (const rule of ['按顺序轮询', '随机', '优先空闲（队列最短）', '优先AGV路径', '优先传送带', '就近原则', '就远原则', '自定义规则']) {
          assert.ok(popup.includes(rule), rule);
        }
        assert.doesNotMatch(popup, /规则内容/);
        assert.doesNotMatch(sidebar, /分配规则/);
        const {default: editor} = await server.ssrLoadModule('/src/components/ProcessFlowProperties.vue');
        const scene = require('./twoLineScene.cjs')();
        async function sourceNames(partType, sourceId, producer) {
          const processFlows = [{partType, rule: 'roundRobin', rows: [{sourceId, targetIds: []}]}];
          const html = await renderToString(h(editor, {item: {...item, processFlows}, components: scene}));
          if (producer) assert.ok(html.includes('title="由' + producer + '产生"'));
          const sourceField = html.match(/<select[^>]*aria-label="第 1 行来源"[^>]*>([\s\S]*?)<\/select>/)[1];
          return Array.from(sourceField.matchAll(/<option[^>]*>([^<]*)<\/option>/g), match => match[1]);
        }
        assert.deepEqual(await sourceNames('Part1', 's3'), ['加工站3', '加工站4']);
        assert.deepEqual(await sourceNames('Part2', 's5', '输入2'), ['加工站5']);
        assert.deepEqual(await sourceNames('Part2', 's3'), ['来源不可用', '加工站5']);
        const rules = scene.find(item => item.id === 'in1').inputRuleRows;
        rules.push({partType: 'Part2', relativeWeight: 0});
        assert.deepEqual(await sourceNames('Part2', 's5', '输入2'), ['加工站5']);
        rules[1].relativeWeight = 10;
        assert.deepEqual(await sourceNames('Part2', 's5', '输入1、输入2'), ['加工站3', '加工站4', '加工站5']);
        const source = {...item, id: 'in', name: '输入', type: 'systemInput', conveyorPortsEnabled: true};
        const machine = {...source, type: 'workstation', name: '设备', id: 'a', groupId: 'g', groupName: '设备组 A', x: 8};
        const processFlows = [{partType: 'Part1', rule: 'custom', customRule: '按批次分配', rows: [{sourceId: 'in', targetIds: ['g']}]}];
        const configured = await renderToString(h(editor, {item: {...item, processFlows}, components: [
          source, machine, {...machine, id: 'b', x: 16}, {type: 'connectionLine', fromId: 'in', toId: 'a'},
          {type: 'connectionLine', fromId: 'in', toId: 'b'},
        ]}));
        for (const label of ['添加约束', '只能前往', '禁止前往', '目标控件或组群']) {
          assert.ok(configured.includes(label), label);
        }
        const unrestricted = await renderToString(h(editor, {
          item: {...item, processFlows: [{partType: 'Part1', rule: 'nearest', rows: []}]},
          components: [source, machine, {...machine, id: 'b', index: 2, x: 16},
            {type: 'connectionLine', fromId: 'in', toId: 'a'}, {type: 'connectionLine', fromId: 'a', toId: 'b'}],
        }));
        assert.match(unrestricted, /工件类型.*分配规则.*添加约束/s);
        assert.doesNotMatch(unrestricted, /<details|已排除/);
        assert.doesNotMatch(unrestricted, /去向预览|<table/);
        assert.doesNotMatch(unrestricted.replace(/<[^>]*>/g, ''), /输入1|设备1|设备2/);
        assert.match(unrestricted, /无需添加约束/);
        const empty = await renderToString(h(editor, {item, components: [
          source, machine, {...machine, id: 'b', index: 2, x: 16},
          {type: 'connectionLine', fromId: 'in', toId: 'a'}, {type: 'connectionLine', fromId: 'in', toId: 'b'},
        ]}));
        assert.match(empty, /暂无约束/);
        assert.doesNotMatch(empty, /去向预览|<table|输入1|设备1|设备2/);
        assert.match(configured, /设备组 A/);
        assert.doesNotMatch(configured, /去向预览|允许前往|已排除|colspan=|class="target-menu"/);
        assert.match(configured, /aria-expanded="false"/);
        assert.equal(configured.match(/<tr\b/g).length, 2);
        const {default: menu} = await server.ssrLoadModule('/src/components/FlowTargetMenu.vue');
        const options = await renderToString(h(menu, {anchor: {}, row: {targetIds: ['a'], options: [
          {id: 'a', label: '设备1', members: [machine], methods: ['传送带']},
          {id: 'b', label: '设备2', members: [{...machine, id: 'b'}], methods: ['AGV']},
        ]}}));
        assert.match(options, /搜索控件或组群.*全选.*清空.*已选 1 项/s);
        assert.match(options, /type="checkbox"[^>]*checked.*设备1.*传送带.*设备2.*AGV.*完成/s);
        assert.equal(options.match(/type="checkbox"/g).length, 2);
        assert.doesNotMatch(configured, /试分配/);
        assert.match(configured, /按批次分配/);
        assert.doesNotMatch(sidebar + popup, /工序流转1|工序表|工件流转/);
        continue;
      }
      if (type === 'node') {
        for (const html of [sidebar, popup]) {
          assert.ok(html.includes('提升机站点'));
          assert.equal(html.includes('提升时间'), item.stationType === 'elevator');
          if (item.stationType !== 'elevator') continue;
          const labels = ['方向调整', '水平尺寸', '垂直尺寸', '控件形状', '提升时间', 'X 坐标', 'Y 坐标'];
          let index = -1;
          for (const label of labels) {
            index = html.indexOf(label, index + 1);
            assert.ok(index >= 0, label);
          }
          assert.match(html.slice(html.indexOf('提升时间'), html.indexOf('X 坐标')), /value="8\.25".*秒/s);
        }
      }
      for (const group of getPropertyDefinition(type).groups) {
        assert.ok(sidebar.includes(group.label) && popup.includes(group.label), type + ' ' + group.label);
      }
      assert.deepEqual(editors(sidebar), editors(popup), type);
      assert.ok(editors(sidebar).length > 0, type);
    }
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
    await server.close();
  }
});
