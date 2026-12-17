import {tts,resample,feats,speech} from "./lib.mjs"; import {recognise} from "./match.mjs";
const sents=[["krok","päť"],["zmeň","osem","na","šesť"],["presuň","päť","za","sedem"],["na","riadku","tri","vymaž"],["na","riadku","dva","vlož","vľavo"],["vymaž","štyri"]];
for(const ws of sents){const parts=[];for(const w of ws){const s=speech(resample(await tts("sk_SK-lili-medium","sk",w+".",1.1),1));parts.push(s,new Float32Array(1600))}
 const all=new Float32Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){all.set(p,o);o+=p.length}
 const r=recognise(await feats(all));console.log(ws.join(" "),"→",r.best.words,"| clear",r.clear.toFixed(2))}
