const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../src/utils', name), 'utf8');
const {getAssemblyPartTypes, getAssemblyBufferError} = vm.runInNewContext(
    read('inputRules.js').replace(/export /g, '') + '\n' +
    read('componentLabel.js').replace(/export /g, '') + '\n' +
    read('partTypeRegistry.js').replace(/^import .*;\r?$/gm, '').replace(/export /g, '') + '\n' +
    read('assemblyBuffer.js').replace(/^import .*;\r?$/gm, '').replace(/export /g, '') +
    '\n;({getAssemblyPartTypes, getAssemblyBufferError})');

test('collects input categories, includes defaults and merges identical categories', () => {
    const types = getAssemblyPartTypes([
        {type: 'systemInput'},
        {type: 'systemInput', inputRuleRows: [{partType: 'Part1'}, {partType: ' B '}]},
        {type: 'systemInput', inputRuleRows: []},
        {type: 'buffer', inputRuleRows: [{partType: 'ignored'}]},
    ]);
    assert.deepEqual(Array.from(types), ['Part1', 'B']);
});

test('requires exact allocation with nonnegative integer capacities', () => {
    const rows = [{partType: 'A', capacity: 3}, {partType: 'B', capacity: 7}];
    assert.equal(getAssemblyBufferError(10, rows, ['A', 'B']), '');
    for (const total of [9, 11, -1, 1.5, NaN, Infinity]) {
        assert.ok(getAssemblyBufferError(total, rows, ['A', 'B']));
    }
    for (const value of [-1, 0.5, '', NaN, Infinity]) {
        assert.ok(getAssemblyBufferError(10, [{partType: 'A', capacity: value}, rows[1]], ['A', 'B']));
    }
    assert.equal(getAssemblyBufferError(0, rows.map(row => ({...row, capacity: 0})), ['A', 'B']), '');
});

test('accepts manually named categories and rejects blank or duplicate names', () => {
    assert.ok(getAssemblyBufferError(2, [{partType: 'A', capacity: 1}, {partType: 'A', capacity: 1}], ['A', 'B']));
    assert.equal(getAssemblyBufferError(2, [{partType: 'custom', capacity: 2}]), '');
    assert.ok(getAssemblyBufferError(2, [{partType: '  ', capacity: 2}]));
    assert.ok(getAssemblyBufferError(2, [{partType: 'A', capacity: 1}, {partType: ' A ', capacity: 1}]));
    assert.ok(getAssemblyBufferError(2, [], ['A']));
    assert.ok(getAssemblyBufferError(2, [], []));
    assert.equal(getAssemblyBufferError(0, [], []), '');
});
