// Corre la vectorización fuera de la página para que no se congele.
importScripts('../silhouette-corte/core.js', 'tracer.js');
onmessage = (e) => {
  const { id, work, ww, wh, opts } = e.data;
  try {
    const r = Tracer.run(work, ww, wh, opts, (p, label) => postMessage({ id, progress: p, label }));
    postMessage({ id, result: r }, r.bg ? [r.bg.buffer] : []);
  } catch (err) {
    postMessage({ id, error: String((err && err.message) || err) });
  }
};
