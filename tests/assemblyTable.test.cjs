const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../src/utils', name), 'utf8');
const api = vm.runInNewContext(read('workstationProperties.js').replace(/export /g, '') + '\n' +
    read('assemblyTable.js').replace(/^import .*;\r?$/gm, '').replace(/export /g, '') +
    '\n;({createAssemblyRow, copyAssemblyRows, getAssemblyTableError, TIME_DISTRIBUTIONS})');
function recipe() {
    const row = api.createAssemblyRow([]);
    row.components = [{partType: 'Part1', quantity: 2}, {partType: 'Part2', quantity: 1}];
    return row;
}
test('assembly and preparation times accept all existing distributions', () => {
    for (const option of api.TIME_DISTRIBUTIONS) {
        const row = recipe();
        row.assemblyTime = {distribution: option.id, parameters: [...option.defaults]};
        row.setupTime = {distribution: option.id, parameters: [...option.defaults]};
        assert.equal(api.getAssemblyTableError([row]), '');
    }
});
test('rejects invalid recipes and ingredient quantities', () => {
    const invalid = [
        row => { row.partType = ' '; },
        row => { row.fillColor = 'invalid'; },
        row => { row.assemblyTime = {distribution: 'normal', parameters: [5, 0]}; },
        row => { row.setupTime = {distribution: 'constant', parameters: [-1]}; },
        row => { row.components = []; },
        row => { row.components[0].partType = ''; },
        row => { row.components[1].partType = ' Part1 '; },
        ...[0, -1, 1.5, '', NaN].map(quantity => row => { row.components[0].quantity = quantity; }),
        ...[0, -1, 1.5, '', NaN].map(quantity => row => { row.outputQuantity = quantity; }),
    ];
    for (const change of invalid) { const row = recipe(); change(row); assert.ok(api.getAssemblyTableError([row])); }
    assert.ok(api.getAssemblyTableError([recipe(), recipe()]));
    assert.equal(api.getAssemblyTableError([]), '');
});
test('saved recipes copy nested data and new rows use an unused type', () => {
    const row = recipe();
    const copy = api.copyAssemblyRows([row]);
    copy[0].components[0].quantity = 9;
    copy[0].assemblyTime.parameters[0] = 900;
    assert.equal(row.components[0].quantity, 2);
    assert.equal(row.assemblyTime.parameters[0], 60);
    assert.equal(api.createAssemblyRow([row]).partType, 'Assembly2');
});

test('output quantity is preserved and older recipes default to one', () => {
    const row = recipe();
    row.outputQuantity = 3;
    assert.equal(api.getAssemblyTableError([row]), '');
    assert.equal(api.copyAssemblyRows([row])[0].outputQuantity, 3);
    delete row.outputQuantity;
    assert.equal(api.copyAssemblyRows([row])[0].outputQuantity, 1);
});

test('ingredient names are optional and manual edits survive saving', () => {
    const row = recipe();
    row.components[0].name = 'Custom part name';
    assert.equal(api.getAssemblyTableError([row]), '');
    const saved = api.copyAssemblyRows([row]);
    assert.equal(saved[0].components[0].name, 'Custom part name');
    assert.equal(saved[0].components[1].name, '');
    saved[0].components[0].name = '';
    assert.equal(api.copyAssemblyRows(saved)[0].components[0].name, '');
});

test('rejects a recipe consuming its own output even with extra whitespace', () => {
    const row = recipe();
    row.components[0].partType = ' ' + row.partType + ' ';
    assert.match(api.getAssemblyTableError([row]), /不能与.*相同/);
});
