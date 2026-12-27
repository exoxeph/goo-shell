import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// GNOME's own events (overview, add-ons, session) stop at the first listener that returns true: later ones never hear them.
test('no shared listener answers true by accident', () => {
    const found = [];
    for (const file of fs.readdirSync('extensions', {recursive: true}).filter(f => f.endsWith('.js'))) {
        fs.readFileSync(`extensions/${file}`, 'utf8').split('\n').forEach((line, i) => {
            if (/const \w+ = \(\w*\) => \(?\s*[\w.]+ = true\)?;/.test(line) || /(overview|extensionManager|sessionMode).*=> \(?\s*[\w.]+ = true/.test(line))
                found.push(`${file}:${i + 1}`);
        });
    }
    assert.deepEqual(found, []);
});
