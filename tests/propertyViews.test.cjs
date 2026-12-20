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
    global.window = {innerWidth: 1440, innerHeight: 900};
    const editors = html => html.match(/<(input|select|table)\b/g) ?? [];
    const controls = Object.values(menuControls).flat();
    controls.push({...controls.find(control => control.type === 'node'), stationType: 'elevator', liftTime: 8.25});
    for (const control of controls) {
      const {type} = control;
      if (type === 'select') continue;
      const item = {...control, id: 's', x: 1, y: 2, width: 2, height: 3, index: 1, nodes: [{x: 0, y: 0}, {x: 2, y: 3}]};
      const sidebar = await renderToString(h(panel, {selectedItem: item, placedComponents: [item]}));
      const context = {};
      const content = await renderToString(h(dialog, {item, placedComponents: [item], applyDraft: () => ({})}), context);
      const popup = content + Object.values(context.teleports ?? {}).join('');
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
