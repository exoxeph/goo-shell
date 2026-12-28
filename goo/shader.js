// SPDX-License-Identifier: GPL-3.0-or-later
// Stands in for the extension's shader.js, which registers these with GNOME. Here an effect stays what it is made of.
export const shaderEffect = (name, uniforms, code, functions = '') => ({name, uniforms, code, functions});
