// Run as an async expression in the Pelagos viewer origin. All generated fields are synthetic.
(async () => {
  const { Globe, sphereMesh } = await import("/src/globe.js");
  const { Camera } = await import("/src/camera.js");
  const { floatTexture, rgbaTexture } = await import("/src/gl.js");
  const { ParticleLayer } = await import("/src/particles.js");
  const { sampleUVAt, timeWeights } = await import("/src/sample.js");
  const { validateManifest } = await import("/src/artifact.js");
  const n = 257;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
  const scene = new Globe(gl, { lineOff: [0], lineXY: [], ringOff: [0], ringXY: [] }, { landSize: [8, 4] });
  const camera = new Camera(canvas);
  camera.dist = 3.2;
  const d2r = Math.PI / 180, r = 6371000;
  const deg = x => x / d2r;
  const rad = x => x * d2r;
  const fixture = (grid, generate) => {
    const data = new Float32Array(4 * grid.nlat * grid.nlon);
    for (let j = 0; j < grid.nlat; j++) for (let i = 0; i < grid.nlon; i++) {
      data.set(generate(grid.lat0 + j * grid.dlat, grid.lon0 + i * grid.dlon), 4 * (j * grid.nlon + i));
    }
    return floatTexture(gl, grid.nlon, grid.nlat, data);
  };
  const global = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
  const uniforms = g => ({ grid: [g.lat0, g.dlat, g.lon0, g.dlon], dims: [g.nlat, g.nlon] });
  const label = (lat, lon) => 0.5 + 0.3 * lat / 90 + 0.12 * Math.cos(rad(lon)) + 0.08 * Math.sin(rad(lon));
  const labelled = fixture(global, (lat, lon) => [label(lat, lon), 0, 1, 0]);
  const draw = (a0, a1, grid, w = 0) => {
    const { mvp, eye } = camera.matrices(1);
    gl.viewport(0, 0, n, n);
    gl.clearColor(0.024, 0.037, 0.059, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    scene.draw(mvp, eye, { mode: 3, a0, a1, ...uniforms(grid), w, ramp: a0, max: 1, alpha: 1 });
    const px = new Uint8Array(4);
    gl.readPixels(n >> 1, n >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px[0];
  };
  const independentCenter = [[34, 32], [-35,-120], [57, 179.9], [-60, -179.9], [85, 90], [-85, -90]];
  const orientation = independentCenter.map(([lat, lon]) => {
    camera.lat = lat; camera.lon = lon;
    return { lat, lon, expected: Math.round(255 * label(lat, lon)), corrected: draw(labelled, labelled, global) };
  });
  const panel = document.createElement("canvas");
  panel.width = 820; panel.height = 416;
  const ctx = panel.getContext("2d");
  ctx.fillStyle = "#080e17"; ctx.fillRect(0, 0, panel.width, panel.height);
  ctx.fillStyle = "#e0e8f2"; ctx.font = "22px system-ui";
  ctx.fillText("Which hemisphere supplied the pixel?", 38, 39);
  ctx.fillStyle = "#9baec2"; ctx.font = "13px system-ui";
  ctx.fillText("Camera at 34°N, 32°E · asymmetric synthetic scalar · same shader and camera", 40, 63);
  const index = sphereMesh().idx;
  const baseline = index.slice();
  for (let i = 0; i < baseline.length; i += 3) [baseline[i + 1], baseline[i + 2]] = [baseline[i + 2], baseline[i + 1]];
  const replaceIndices = data => {
    gl.bindVertexArray(scene.vao);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  };
  const expectedFar = Math.round(255 * label(-34, -148));
  camera.lat = 34; camera.lon = 32; camera.dist = 4.65;
  const preview = (indices, x, heading, side, expected) => {
    replaceIndices(indices);
    const got = draw(labelled, labelled, global);
    ctx.drawImage(canvas, x + 34, 94);
    ctx.strokeStyle = "#f19b72";
    ctx.beginPath(); ctx.arc(x + 34 + n / 2, 94 + n / 2, 5, 0, 2 * Math.PI); ctx.stroke();
    ctx.fillStyle = "#e0e8f2"; ctx.font = "17px system-ui"; ctx.fillText(heading, x, 366);
    ctx.fillStyle = "#9baec2"; ctx.font = "13px ui-monospace";
    ctx.fillText(side + "   " + got + " / 255", x, 390);
    return { readback: got, expected };
  };
  const oldCenter = preview(baseline, 54, "Original winding · f1ec288", "34°S · 148°W", expectedFar);
  const newCenter = preview(index, 454, "Corrected winding · 6b2c0b8", "34°N ·  32°E", orientation[0].expected);
  const images = [{ file: "winding-readback.png", data: panel.toDataURL() }];

  camera.lat = 0; camera.lon = 5;
  const regional = { lat0: -1, dlat: 1, nlat: 3, lon0: 0, dlon: 1, nlon: 4 };
  const regionalField = fixture(regional, (_, lon) => [0.2 * (lon + 1), 0, 1, 0]);
  const sampleTexture = draw(regionalField, regionalField, regional);
  const dry = fixture(global, () => [0, 0, 0, 0]);
  const wet = fixture(global, () => [0.8, 0, 1, 0]);
  const exactWet = draw(wet, dry, global, 0);
  const memory = {
    oceanInt16Bytes: window.__pelagos.src.ocean?.f.data.byteLength ?? null,
    oceanTextureCacheAndStagingBytes: 5 * 709 * 1500 * 16,
    twoFullWindCachesAndStagingBytes: 82 * 181 * 360 * 16
  };
  const temporal = {
    weightsAtInteriorKnot: timeWeights([0, 6, 12], 6),
    cpuExactWetThenMissing: sampleUVAt({
      data: Int16Array.from([...new Array(8).fill(0), ...new Array(8).fill(8), ...new Array(8).fill(-32768)]),
      nlat: 2, nlon: 2, entry: { scale: 0.1, missing: -32768 }
    }, { lat0: 0, dlat: 1, nlat: 2, lon0: 0, dlon: 180, nlon: 2 }, [0, 6, 12], 6, 0.5, 10).map(x => String(x)),
    gpuExactWetRed: exactWet, expectedWetRed: 204,
  };
  const manifest = { format: "pelagos-artifact", format_version: 1, artifact_id: "audit-case", mode: "historical",
    valid_times: ["2022-01-01T06:00:00Z", "2022-01-01T06:00:00Z"],
    grid: { lat0: 0, dlat: 0, nlat: 2, lon0: 0, dlon: 180, nlon: 2 },
    fields: [{ name: "wind10m", role: "prediction", kind: "local_prediction", file: "wind10m.prediction.i16.gz", shape: [2,2,2,2], scale: 0, offset: 0 }]
  };
  const invalidManifestAccepted = validateManifest(manifest) === manifest;
  gl.getExtension("EXT_color_buffer_float");
  const particle = (texture, lat, lon, dt) => {
    const layer = new ParticleLayer(gl, { side: 1, trail: 2, radius: 1.0015, dt, lifetime: 999, drop: 0,
      speedMax: 10, seed: 1, floor: 0, ramp: rgbaTexture(gl, new Uint8Array([255,255,255,255])) });
    gl.bindTexture(gl.TEXTURE_2D, layer.state[0]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array([lat, lon, 20, 1]));
    layer.step({ f0: texture, f1: texture, w: 0, ...uniforms(global) });
    return Array.from(layer.readState());
  };
  const tangent = fixture(global, () => [10, 10, 1, 0]);
  const duration = 7200, start = 80, endLat = rad(start) + 10 * duration / r;
  const rhumb = deg(Math.log(Math.tan(Math.PI / 4 + endLat / 2) / Math.tan(Math.PI / 4 + rad(start) / 2)));
  const midpoint = deg(10 * duration / (r * Math.cos((rad(start) + endLat) / 2)));
  const advection = { gpu: particle(tangent, start, 0, duration), expectedLat: deg(endLat), exactLon: rhumb, midpointLon: midpoint };
  const coastal = fixture(global, (_, lon) => [3, 0, lon === 2 ? 0 : 1, 0]);
  const coastalStep = particle(coastal, 0, 0.5, 52000);
  return { orientation, oldCenter, newCenter, temporal, memory, invalidManifestAccepted,
    regional: { lat: 0, lon: 5, renderedRed: sampleTexture, expected: "outside coverage" },
    advection, coastalStep, images, glError: gl.getError() };
})()
