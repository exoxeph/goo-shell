// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's goo in a browser: goo/ is the extension's own code, unchanged. This runs its shaders on a WebGL canvas that lies
// over a picture of the desktop, and shows the open panel where the goo has dried.
import {Goo, Look, NOISE, POINT, SKY, arrivalOf} from './goo/venom/look.js';
import {BAND, Web} from './goo/venom/web.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TYPICAL = Math.sqrt(900 * 660);       // as the extension's island.js has it
const NORMAL = 1.4;                         // and its clock at the normal goo speed

// the panel's picture, there where the goo has dried
const Panel = {name: 'Panel', uniforms: Goo.uniforms, functions: `${NOISE}${arrivalOf(5)}
    uniform sampler2D panel;`, code: `
    vec2 c = ${POINT}, q = abs(vec2(c.x, c.y - body.y * 0.5 + 20.0)) - vec2(body.x, body.y * 0.5 + 20.0) + body.z;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - body.z;
    float dried = time.x > ${BAND.toFixed(4)} ? smoothstep(1.0, 1.06, (time.x - arrival(round_(c), turn_(c))) / ${BAND.toFixed(4)}) : 0.0;
    cogl_color_out = vec4(texture2D(panel, uv).rgb, 1.0) * dried * clamp(0.5 - edge * place.w, 0.0, 1.0);`};

const VERTEX = `#version 300 es
out vec2 uv;
uniform float up;
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    uv = vec2(p.x, mix(p.y, 1.0 - p.y, up));
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const fragment = ({uniforms, functions, code}) => `#version 300 es
precision highp float;
precision highp int;
#define texture2D texture
in vec2 uv;
out vec4 cogl_color_out;
uniform sampler2D cogl_sampler0;
vec4 cogl_tex_coord_in[1];
${Object.entries(uniforms).map(([name, type]) => {
        const [size, count] = [type].flat();
        return `uniform ${size === 1 ? 'float' : `vec${size}`} ${name}${count ? `[${count}]` : ''};`;
    }).join('\n')}
${functions}
void main() {
    cogl_tex_coord_in[0] = vec4(uv, 0.0, 1.0);
    ${code}
}`;

const seeded = seed => () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

export class Pour {
    /** `scene`: {width, height: what the canvas covers, x: where the island's middle is, box: {width, height, pill, bar}, radius,
     * sky: 40 colours}, in the desktop's own pixels. */
    constructor(canvas, scene) {
        Object.assign(this, {canvas, scene, looks: {}});
        const gl = this.gl = canvas.getContext('webgl2', {premultipliedAlpha: true, antialias: false});
        if (!gl) throw new Error('no WebGL 2');
        gl.bindVertexArray(gl.createVertexArray());
        this.programs = new Map([Goo, Panel, Look].map(effect => [effect, this._program(effect)]));
        this.target = gl.createFramebuffer();
        Object.assign(this, {ease: 1, took: 16, last: 0});
    }

    _program(effect) {
        const {gl} = this, program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(effect)]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw new Error(`${effect.name}: ${gl.getProgramInfoLog(program)}`);
        const at = {};
        for (const name of [...Object.keys(effect.uniforms), 'up', 'panel', 'cogl_sampler0'])
            at[name] = gl.getUniformLocation(program, name);
        return {program, at};
    }

    _texture(smooth) {
        const {gl} = this, texture = gl.createTexture(), filter = smooth ? gl.LINEAR : gl.NEAREST;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
            gl.texParameteri(gl.TEXTURE_2D, key, value);
        return texture;
    }

    /** A picture of the open panel, as large as the canvas. `light`: the white goo. */
    wear(name, picture, light = 0) {
        const {gl} = this, texture = this._texture(true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        this.looks[name] = {texture, light};
    }

    /** `shown`: CSS pixels it is wide. Whether that is news. */
    fit(shown) {
        const full = Math.min(1650, Math.round(shown * Math.min(devicePixelRatio || 1, 2)));
        if (this.full === full) return false;
        this.full = full;
        return true;
    }

    // while it moves a dot for each pixel of the desktop, as the extension has it, and fewer where that is too much for the
    // graphics chip; as sharp as the screen once it lies still
    _dots(moving) {
        const {canvas, gl, scene} = this, now = performance.now(), took = now - this.last;
        this.last = now;
        if (moving && took < 200) {
            this.took = this.took * 0.85 + took * 0.15;
            if (this.took > 24 && this.ease > 0.7) {
                this.ease *= 0.8;
                this.took = 16;
            }
        }
        const width = moving ? Math.min(this.full, Math.round(scene.width * this.ease)) : this.full;
        if (canvas.width === width) return;
        canvas.width = width;
        canvas.height = Math.round(width * scene.height / scene.width);
        this.dots = width / scene.width;
        this.size = [Math.round(scene.width * this.dots + 3), Math.round(scene.height * this.dots + 3)];
        gl.deleteTexture(this.tall);
        this.tall = this._texture(false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ...this.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    _run(effect, values, textures, up) {
        const {gl} = this, {program, at} = this.programs.get(effect);
        gl.useProgram(program);
        gl.uniform1f(at.up, up);
        for (const [name, value] of Object.entries(values)) {
            if (at[name])
                gl[`uniform${[effect.uniforms[name]].flat()[0]}fv`](at[name], [value].flat());
        }
        Object.entries(textures).forEach(([name, texture], i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(at[name], i);
        });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** `paused`: nothing follows this picture for now, so it may be as sharp as the screen. */
    draw(web, name, paused = false) {
        const {gl, canvas, scene} = this, {texture, light} = this.looks[name], {box, radius} = scene;
        this._dots(Boolean(web) && !web.rests && !paused);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!web || web.front === 0 && !web.opening) return;
        const gone = clamp((web.front - 1) / 0.35), flat = (...parts) => web.lines.flatMap(line => parts.flatMap(part => line[part]));
        const values = {
            frame: [scene.width, scene.height], place: [scene.x, 0, 1, this.dots],
            body: [box.width / 2, box.height, radius, clamp(Math.sqrt(box.width * box.height) / TYPICAL, 0.55, 1.2)],
            time: [web.front, web.seed, web.swell, gone * gone * (3 - 2 * gone)],
            angles: web.lines.map(line => line.angle), ends: flat('from', 'to'), state: flat('out', 'hit', 'wave', 'turns'),
        };
        if (web.opening && web.rests) return this._run(Panel, values, {panel: texture}, 1);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tall, 0);
        gl.viewport(0, 0, ...this.size);
        this._run(Goo, values, {}, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this._run(Panel, values, {panel: texture}, 1);
        this._run(Look, {...values, sky: scene.sky, light, room: [box.width / 2, box.height, radius], screen: scene.screen}, {cogl_sampler0: this.tall}, 1);
    }

    /** A web that is thrown now; with a seed always the same one. */
    web(seed = Math.random() * 1e9) {
        const random = Math.random;
        Math.random = seeded(seed);
        try {
            const web = new Web(this.scene.box);
            web.open();
            return web;
        } finally {
            Math.random = random;
        }
    }
}

/** Moves a web on by `seconds` of the desktop's time; whether it still moves. */
export function pass(web, seconds) {
    let moving = true;
    for (let left = seconds; left > 1e-6; left -= 1 / 240)
        moving = web.step(Math.min(left, 1 / 240) * NORMAL);
    return moving;
}

/** What the goo mirrors: a picture of the wallpaper, made tiny. */
export function skyOf(picture) {
    const small = document.createElement('canvas');
    small.width = SKY.width;
    small.height = SKY.height;
    const pen = small.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, SKY.width, SKY.height);
    return [...pen.getImageData(0, 0, SKY.width, SKY.height).data].filter((_, i) => i % 4 < 3).map(v => v / 255);
}
