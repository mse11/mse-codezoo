import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const root=new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/\/$/, ""), vendor=root+"/mse_codezoo/web/vendor", web=root+"/packages/mse-voicekit/mse_voicekit/web";
const u=(p)=>pathToFileURL(p).href;
const voices=process.env.APPDATA+"/CodeZoo/voices/"; const home=process.env.LOCALAPPDATA+"/mse-voicekit/";
const {speech,RATE}=await import(u(web+"/compare.js")); const {logMel}=await import(u(web+"/earshot/features.js"));
export {speech,RATE};
const mel=new Float32Array(new Uint8Array(fs.readFileSync(web+"/earshot/mel_filters.bin")).buffer);
const ort=await import(u(vendor+"/onnxruntime/ort.wasm.min.js"));
ort.env.wasm.wasmPaths={mjs:u(vendor+"/onnxruntime/ort-wasm-simd-threaded.js"),wasm:u(vendor+"/onnxruntime/ort-wasm-simd-threaded.wasm")}; ort.env.wasm.numThreads=1;
const create=createRequire(import.meta.url)(vendor+"/piper-phonemize/piper_phonemize.js");
const {createPhonemizer}=await import(u(vendor+"/../phonemizer.js"));
const f=(n)=>new Uint8Array(fs.readFileSync(vendor+"/piper-phonemize/"+n)).buffer; const wasm=f("piper_phonemize.wasm"),data=f("piper_phonemize.data");
const phon=createPhonemizer((print)=>create({print,printErr:()=>{},noInitialRun:true,wasmBinary:wasm,getPreloadedPackage:()=>data}));
const vs={};
export async function tts(voice,lang,text,pace=1){
  vs[voice]??={s:await ort.InferenceSession.create(fs.readFileSync(voices+voice+".onnx")),c:JSON.parse(fs.readFileSync(voices+voice+".onnx.json"))};
  const {s,c}=vs[voice],m=c.phoneme_id_map,ids=[];
  for(const l of await phon(lang,text)){ids.push(...m["^"],...m["_"]);for(const p of JSON.parse(l).phonemes)if(m[p])ids.push(...m[p],...m["_"]);ids.push(...m["$"]);}
  const r=await s.run({input:new ort.Tensor("int64",BigInt64Array.from(ids,BigInt),[1,ids.length]),input_lengths:new ort.Tensor("int64",BigInt64Array.from([BigInt(ids.length)]),[1]),scales:new ort.Tensor("float32",Float32Array.from([c.inference.noise_scale,pace,c.inference.noise_w]),[3])});
  return {x:r[s.outputNames[0]].data,rate:c.audio.sample_rate};
}
// windowed-sinc resample; up>1 = sped up (higher)
export function resample({x,rate},up=1){const step=rate*up/RATE,n=Math.floor(x.length/step),out=new Float32Array(n),cut=Math.min(1,1/step),H=16/cut;
  for(let i=0;i<n;i++){const p=i*step;let a=0,w=0;for(let j=Math.max(0,Math.ceil(p-H));j<=Math.min(x.length-1,p+H);j++){const d=p-j,z=Math.PI*d*cut,k=(d?Math.sin(z)/z:1)*(0.5+0.5*Math.cos(Math.PI*d/H));a+=x[j]*k;w+=k;}out[i]=w?a/w:0;}return out;}
let enc;
export async function feats(audio){enc??=await ort.InferenceSession.create(fs.readFileSync(home+"model/encoder.onnx"),{externalData:[{path:"encoder.onnx.data",data:fs.readFileSync(home+"model/encoder.onnx.data")}],logSeverityLevel:3});
  const s=speech(audio);if(!s)return null;const pad=new Float32Array(s.length+6400);pad.set(s,3200);const {data,frames}=logMel(pad,mel);
  const o=await enc.run({features:new ort.Tensor("float32",data,[1,frames,128])},["h_ts"]);const [,c,size]=o.h_ts.dims;return {frames:c,size,data:Float32Array.from(o.h_ts.data)};}
export function readWav(p){const b=fs.readFileSync(p);let o=12;while(b.toString("latin1",o,o+4)!=="data")o+=8+b.readUInt32LE(o+4);const n=b.readUInt32LE(o+4)/2;return {rate:b.readUInt32LE(24),x:Float32Array.from({length:n},(_,i)=>b.readInt16LE(o+8+2*i)/32768)};}
