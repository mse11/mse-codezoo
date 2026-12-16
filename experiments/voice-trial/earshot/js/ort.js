// From Earshot by Robert Wittams (github.com/rjwittams/earshot), Apache-2.0, see ../LICENSE.
// Changed for CodeZoo: TypeScript types removed, imports renamed from .ts to .js.
// ONNX Runtime Web comes from this computer (models/ort), not from a CDN.
// ONNX Runtime Web, from the CDN. Imported by URL rather than through the page's import map, so the model worker
// (which has no import map) loads the same build. Its types are onnxruntime-common's (tsconfig "paths").
export * from "../../models/ort/ort.webgpu.min.mjs";
