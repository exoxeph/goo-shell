// Puts the playground and the cat into one file that opens with a double click: node tools/cat/build.mjs <out.html>
import fs from 'node:fs';
const here = new URL('.', import.meta.url), shared = new URL('../../extensions/goocat@local/cat/', here);
const read = f => fs.readFileSync(new URL(f, /^(moves|draw|brain)/.test(f) ? shared : here), 'utf8');
const plain = f => read(f).replace(/^import .*$/gm, '').replace(/^export (?=const|function|class)/gm, '');
const wrap = (f, names, needs = '') => `const {${names}} = (() => {${needs}\n${plain(f)}\nreturn {${names}};})();`;
const code = [wrap('moves.js', 'MOVES, REST, mix'), wrap('draw.js', 'LOOKS, shapes, yarn, bones'), wrap('brain.js', 'Cat'),
    wrap('paint-canvas.js', 'paint'), plain('playground.js')].join('\n');
fs.writeFileSync(process.argv[2], read('playground.html').replace('<script type="module" src="playground.js"></script>', () => `<script>\n${code}\n</script>`));
