import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('what add-ons share is the same in each', () => {
    const {status, stdout} = spawnSync('tools/copies.sh', ['--check'], {encoding: 'utf8'});
    assert.equal(stdout, '');
    assert.equal(status, 0);
});
