// GLSL that the height pictures as large as a monitor share: a box, a wet skin, and strands (strand.js).
import {SKIN} from './look.js';

export const BOX = `
    float box(vec2 p, vec4 r, float rad) {
        vec2 h = r.zw * 0.5, q = abs(p - r.xy - h) - h + rad;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    }
`;

/** skin: at `along`, closed from 0 to 1, inside its outline by so much: height, cover, how wet (times cover). */
export const FLESH = `${SKIN}${BOX}
    vec3 skin(vec2 along, float closed, float wet, float inside, vec2 cell, float seed) {
        if (closed <= 0.0 || inside < -3.0)
            return vec3(0.0);
        float d = inside * place.w;
        if (closed < 1.0) {
            float m = holes(along / cell + seed * 17.0, closed);
            d = min(d, m / clamp(length(vec2(dFdx(m), dFdy(m))), 0.0001, 0.07 / place.w));
        }
        float cover = clamp(d + 0.5, 0.0, 1.0);
        if (wet <= 0.004)
            return vec3(0.0, cover, 0.0);
        float cord = fbm(vec2(along.x / 23.0 + 0.6 * vn(along / vec2(150.0, 70.0)), along.y / 180.0 + seed)), fine = vn(along / vec2(6.3, 110.0));
        return vec3(((1.0 - exp(-max(d, 0.0) / place.w / 6.0)) * 10.0 + cord * 30.0 + fine * 3.0) * (0.10 + 0.90 * wet) * cover, cover, wet * cover);
    }
`;

/** threads, or another `name`: `count` of the strands in `ends` and `ways`, at most `most`: height, cover. */
export const strands = (most, name = 'threads', ends = 'ends') => `
    vec2 ${name}(vec2 p, float count) {
        vec2 all = vec2(0.0);
        int n = int(count + 0.5);
        for (int i = 0; i < ${most}; i++) {
            if (i >= n)
                break;
            vec4 e = ${ends}[i], way = ways[i];
            vec2 along = e.zw - e.xy, q = p - e.xy;
            float l = max(length(along), 0.01);
            along /= l;
            float t = dot(q, along) / l, off = abs(dot(q, vec2(-along.y, along.x)) - way.z * 3.0 * t * (1.0 - t));
            if (t < 0.0 || t > 1.0 || off > way.x + 1.0)
                continue;
            float w = way.y < 0.0 ? mix(way.x, -way.y, t) : way.y + (way.x - way.y) * (exp(-t * l / way.w) + exp(-(1.0 - t) * l / way.w));
            all = max(all, thread(off, w));
        }
        return all;
    }
`;

/** The end of such a picture: the higher of a skin and the strands. */
export const LAID = `
    float cover = max(goo.y, thread.y);
    cogl_color_out = picture(max(goo.x, thread.x), cover, cover > 0.0 ? 1.0 - max(goo.z, thread.y) / cover : 0.0, 0.0);
`;
