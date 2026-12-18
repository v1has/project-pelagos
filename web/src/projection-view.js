// Sets the uniforms of the PROJECT shader snippet from Camera.matrices(): the globe's
// matrix and eye, or, when view.flat is [x, y, scale, aspect], the flat ocean map.
import { basisMatrix } from "./projection.js";

const B = basisMatrix();

export function setView(gl, u, view) {
  gl.uniformMatrix4fv(u.uMVP, false, view.mvp);
  gl.uniform3fv(u.uEye, view.eye);
  gl.uniform1i(u.uProj, view.flat ? 1 : 0);
  if (view.flat) {
    gl.uniform4fv(u.uView, view.flat);
    gl.uniformMatrix3fv(u.uBasis, false, B);
  }
}
