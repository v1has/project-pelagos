// Sets the uniforms of the PROJECT shader snippet from Camera.matrices(): the globe's
// matrix and eye, or, when view.flat is [x, y, scale, aspect], the flat ocean map.
import { basisMatrix } from "./projection.js";
import { bindTex } from "./gl.js";

const B = basisMatrix();

export function setView(gl, u, view) {
  gl.uniformMatrix4fv(u.uMVP, false, view.mvp);
  gl.uniform3fv(u.uEye, view.eye);
  const part = view.flat && view.open !== null && view.open !== undefined;        // on the way from the globe to the map
  gl.uniform1i(u.uProj, part ? 2 : view.flat ? 1 : 0);
  if (part) gl.uniform1f(u.uOpen, view.open);
  if (view.flat) {
    gl.uniform4fv(u.uView, view.flat);
    gl.uniformMatrix3fv(u.uBasis, false, B);
  }
  if (view.earth) setEarth(gl, u, view);
}

// Uniforms of EARTH_SHAPE. view.earth: {ground, height: layers (earth.js), disp, relief, sea, step,
// cut: null | {m, t, s, half, width}}. Texture units 6 and 7 are kept for the two shapes, 11 for the fine coast (globe.js); earth.js has 0 to 5 and 8 to 10.
export const NEAR_UNIT = 11;
export function setEarth(gl, u, { earth: e }) {
  for (const [l, unit, tex, k] of [[e.ground, 6, "uGround", "G"], [e.height, 7, "uHeight", "H"]]) {
    gl.uniform1i(u[tex], bindTex(gl, unit, l.tex));
    gl.uniform4fv(u[`uGrid${k}`], l.gridVec); gl.uniform2i(u[`uDims${k}`], l.dims[0], l.dims[1]); gl.uniform2f(u[`uSo${k}`], l.scales[0], l.scales[1]);
  }
  gl.uniform3fv(u.uDisp, e.disp);
  gl.uniform3fv(u.uRelief, e.relief);
  gl.uniform1f(u.uSea, e.sea);
  gl.uniform1f(u.uStep, e.step);
  const c = e.cut;
  gl.uniform4f(u.uCutT, ...(c ? [...c.t, c.half] : [0, 0, 0, 0]));
  gl.uniform4f(u.uCutS, ...(c ? [...c.s, c.width] : [0, 0, 0, 0]));
  gl.uniform3f(u.uCutM, ...(c ? c.m : [0, 0, 0]));
}

// The #define a program needs for this view, as a key for caches of compiled programs.
export const shaped = (view) => (view.earth ? "SHAPED" : "");
