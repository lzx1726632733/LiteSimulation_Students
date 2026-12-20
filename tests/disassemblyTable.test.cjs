const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../src/utils', name), 'utf8');
const api = vm.runInNewContext(read('workstationProperties.js').replace(/export /g, '') + '\n' +
    read('disassemblyTable.js').replace(/^import .*;\r?$/gm, '').replace(/export /g, '') +
    '\n;({createDisassemblyRow, copyDisassemblyRows, getDisassemblyTableError, TIME_DISTRIBUTIONS})');
function recipe() {
    const row = api.createDisassemblyRow([]);
    row.partType = 'Assembly1';
    row.outputs = [{partType: 'Part1', quantity: 2}, {partType: 'Part2', quantity: 1}];
    return row;
}
test('disassembly and preparation times accept all existing distributions', () => {
    for (const option of api.TIME_DISTRIBUTIONS) {
        const row = recipe();
        row.disassemblyTime = {distribution: option.id, parameters: [...option.defaults]};
        row.setupTime = {distribution: option.id, parameters: [...option.defaults]};
        assert.equal(api.getDisassemblyTableError([row]), '');
    }
});
test('rejects invalid recipes and output part quantities', () => {
    const invalid = [
        row => { row.partType = ' '; },
        row => { row.fillColor = 'invalid'; },
        row => { row.disassemblyTime = {distribution: 'normal', parameters: [5, 0]}; },
        row => { row.setupTime = {distribution: 'constant', parameters: [-1]}; },
        row => { row.outputs = []; },
        row => { row.outputs[0].partType = ''; },
        row => { row.outputs[1].partType = ' Part1 '; },
        ...[0, -1, 1.5, '', NaN].map(quantity => row => { row.outputs[0].quantity = quantity; }),
        ...[0, -1, 1.5, '', NaN].map(quantity => row => { row.inputQuantity = quantity; }),
    ];
    for (const change of invalid) { const row = recipe(); change(row); assert.ok(api.getDisassemblyTableError([row])); }
    assert.ok(api.getDisassemblyTableError([recipe(), recipe()]));
    assert.equal(api.getDisassemblyTableError([]), '');
});
test('saved recipes copy nested data and new inputs start blank', () => {
    const row = recipe();
    const copy = api.copyDisassemblyRows([row]);
    copy[0].outputs[0].quantity = 9;
    copy[0].disassemblyTime.parameters[0] = 900;
    assert.equal(row.outputs[0].quantity, 2);
    assert.equal(row.disassemblyTime.parameters[0], 60);
    assert.equal(api.createDisassemblyRow().partType, '');
});

test('input quantity is preserved and older recipes default to one', () => {
    const row = recipe();
    row.inputQuantity = 3;
    assert.equal(api.getDisassemblyTableError([row]), '');
    assert.equal(api.copyDisassemblyRows([row])[0].inputQuantity, 3);
    delete row.inputQuantity;
    assert.equal(api.copyDisassemblyRows([row])[0].inputQuantity, 1);
});

test('output part names are optional and manual edits survive saving', () => {
    const row = recipe();
    row.outputs[0].name = 'Custom part name';
    assert.equal(api.getDisassemblyTableError([row]), '');
    const saved = api.copyDisassemblyRows([row]);
    assert.equal(saved[0].outputs[0].name, 'Custom part name');
    assert.equal(saved[0].outputs[1].name, '');
    saved[0].outputs[0].name = '';
    assert.equal(api.copyDisassemblyRows(saved)[0].outputs[0].name, '');
});

test('disassembly preserves consumed quantity separately from multiple output quantities', () => {
    const row = recipe();
    row.inputQuantity = 2;
    row.outputs = [{partType: 'Bolt', quantity: 8, name: 'Bolt'}, {partType: 'Plate', quantity: 2, name: 'Plate'}];
    assert.equal(api.getDisassemblyTableError([row]), '');
    const saved = api.copyDisassemblyRows([row])[0];
    assert.equal(saved.inputQuantity, 2);
    assert.deepEqual(Array.from(saved.outputs, part => part.quantity), [8, 2]);
    assert.equal(saved.outputQuantity, undefined);
    assert.equal(saved.components, undefined);
});

test('rejects a recipe consuming its own output even with extra whitespace', () => {
    const row = recipe();
    row.outputs[0].partType = ' ' + row.partType + ' ';
    assert.match(api.getDisassemblyTableError([row]), /不能与.*相同/);
});
