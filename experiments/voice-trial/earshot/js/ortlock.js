// From Earshot by Robert Wittams (github.com/rjwittams/earshot), Apache-2.0, see ../LICENSE.
// Changed for CodeZoo: TypeScript types removed, imports renamed from .ts to .js.
// One model call at a time. The speech model and the voice model are separate ONNX Runtime sessions on the same
// WebGPU device; letting their run() calls overlap (live mode labels speakers while it transcribes) can stall
// both, so every model call goes through this queue.
let tail                   = Promise.resolve();
export function exclusive   (fn                          )             {
  const run = tail.then(fn, fn);
  tail = run.catch(() => {});
  return run;
}
