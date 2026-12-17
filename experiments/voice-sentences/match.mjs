// Connected-word matching: which sentence of a small grammar fits a whole recording best.
import fs from "node:fs"; const K=new URL("../../", import.meta.url).href+"packages/mse-voicekit/mse_voicekit/web/";
const {unpack}=await import(K+"ready.js"); const {levelled}=await import(K+"compare.js");
const ex=new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")+"packages/mse-voicekit/mse_voicekit/web/examples/sk";
const P=unpack(JSON.parse(fs.readFileSync(ex+".json")),new Uint8Array(fs.readFileSync(ex+".bin")).buffer);
const PEN=+(process.env.PEN??0.1), S=768, EDGE=+(process.env.EDGE??3);
const rd=(p)=>{const j=JSON.parse(fs.readFileSync(p));return {frames:j.frames,size:S,data:Float32Array.from(j.data)}};
const lv=(f)=>levelled([f],P.mean).sounds[0];
const T={...P.words}; for(const w of ["na","za","riadku","vlož","jedna","dve"])T[w]=[[1,1],[1.3,1],[0.85,1],[1.25,1.15],[1.45,1.3]].map(([p,u])=>lv(rd(`s/w-${w}-${p}-${u}.json`)));
// a word's templates without the quiet before and after; the quiet frames are the silence model
const sil=[];const W={};
for(const [w,list] of Object.entries(T)){W[w]=list.map(f=>{const n=f.frames;for(const t of [0,1,n-2,n-1])sil.push(f.data.subarray(t*S,(t+1)*S));const a=Math.min(EDGE,(n-2)>>1);return {frames:n-2*a,data:f.data.subarray(a*S,(n-a)*S)}})}
const N=["jeden","dva","tri","štyri","päť","šesť","sedem","osem","deväť","desať"];
const num=(i)=>i===0?["jeden","jedna"]:i===1?["dva","dve"]:[N[i]];const w=(x)=>[x];
const ADD=["krok","vľavo","vpravo","zober","opakuj"];const nums=[...Array(10).keys()];
const C=[];const add=(slots,mean)=>C.push({slots,mean});
for(const a of ADD)add([w(a)],a);
for(const a of ["krok","opakuj"])for(const x of nums)add([w(a),num(x)],`${a} ${x+1}`);
for(const x of nums){add([w("vymaž"),num(x)],`delete ${x+1}`);add([w("na"),w("riadku"),num(x),w("vymaž")],`delete ${x+1}`);
 for(const a of ADD)add([w("na"),w("riadku"),num(x),w("vlož"),w(a)],`insert ${x+1} ${a}`);
 for(const y of nums){add([w("zmeň"),num(x),w("na"),num(y)],`change ${x+1} ${y+1}`);add([w("presuň"),num(x),w("za"),num(y)],`move ${x+1} ${y+1}`);
  add([w("na"),w("riadku"),num(x),w("zmeň"),w("na"),num(y)],`change ${x+1} ${y+1}`);
  for(const a of ["krok","opakuj"])add([w("na"),w("riadku"),num(x),w("zmeň"),w(a),w("na"),num(y)],`change ${x+1} ${y+1}`);
  add([w("na"),w("riadku"),num(x),w("vlož"),w("krok"),num(y)],`insert ${x+1} krok ${y+1}`)}}
// local distances: utterance frame x every template frame, computed once
export function recognise(utt,cands=C){
 const u=lv(utt),Tn=u.frames;const dist=new Map();
 const local=(tpl)=>{let d=dist.get(tpl);if(d)return d;d=new Float32Array(Tn*tpl.frames);for(let t=0;t<Tn;t++)for(let j=0;j<tpl.frames;j++){let s=0;for(let k=0,p=t*S,q=j*S;k<S;k++)s+=u.data[p+k]*tpl.data[q+k];d[t*tpl.frames+j]=1-s}dist.set(tpl,d);return d};
 const silD=new Float32Array(Tn);for(let t=0;t<Tn;t++){let b=9;for(const f of sil){let s=0;for(let k=0;k<S;k++)s+=u.data[t*S+k]*f[k];b=Math.min(b,1-s)}silD[t]=b}
 const out=[];
 for(const c of cands){
  // enter[t]: best cost of having matched the sentence so far ending at frame t-1 (t frames used); quiet may come first
  let enter=new Float64Array(Tn+1).fill(1/0),steps=new Float64Array(Tn+1);enter[0]=0;const Q=+(process.env.QUIET||4);for(let t=1;t<=Math.min(Tn,Q);t++){enter[t]=enter[t-1]+silD[t-1];steps[t]=t}
  for(const slot of c.slots){const next=new Float64Array(Tn+1).fill(1/0),nst=new Float64Array(Tn+1);
   for(const w of slot)for(const tpl of W[w]){const J=tpl.frames,d=local(tpl);
    // D over (t, j): word frames j matched against utterance frames, starting right after `enter`
    let prev=new Float64Array(J).fill(1/0),pst=new Float64Array(J);
    for(let t=0;t<Tn;t++){const cur=new Float64Array(J).fill(1/0),cst=new Float64Array(J);
     for(let j=0;j<J;j++){const l=d[t*J+j];let b=1/0,bs=0;
      if(j===0&&enter[t]+l<b){b=enter[t]+l;bs=steps[t]+1}
      if(prev[j]+l+PEN<b){b=prev[j]+l+PEN;bs=pst[j]} // stay on a frame (slower)
      if(j>0&&prev[j-1]+l<b){b=prev[j-1]+l;bs=pst[j-1]+1}
      if(j>0&&cur[j-1]+l<b){b=cur[j-1]+l;bs=cst[j-1]+1} // more word frames on one sound frame
      cur[j]=b;cst[j]=bs}
     if(cur[J-1]/Math.max(1,cst[J-1])<(next[t+1]/Math.max(1,nst[t+1])||1/0)||next[t+1]===1/0){if(cur[J-1]<next[t+1]){next[t+1]=cur[J-1];nst[t+1]=cst[J-1]}}
     prev=cur;pst=cst}}
   // quiet between words
   {const base=Float64Array.from(next),bst=Float64Array.from(nst);for(let t=1;t<=Tn;t++)for(let q=1;q<=Math.min(Q,t);q++){let c=base[t-q];if(c===1/0)continue;for(let k=t-q;k<t;k++)c+=silD[k];if(c<next[t]){next[t]=c;nst[t]=bst[t-q]+q}}}
   enter=next;steps=nst}
  out.push({mean:c.mean,words:c.slots.map(s=>s[0]).join(" "),score:enter[Tn]/(Tn+steps[Tn])})}
 out.sort((a,b)=>a.score-b.score);
 const best=out[0],other=out.find(o=>o.mean!==best.mean);return {best,other,clear:other.score/best.score,all:out}}
export const candidates=C.length;
if(process.argv[1].endsWith("match.mjs")){
 const list=JSON.parse(fs.readFileSync("s/list.json"));console.log("candidates",C.length);
 for(const tag of (process.argv[2]||"lili,child,ljs").split(",")){let ok=0,tot=0,sure=0,sureWrong=0;const bad=[];const t0=Date.now();
  for(const [i,s] of list.entries()){const p=`s/${tag}-${i}.json`;if(!fs.existsSync(p))continue;const r=recognise(rd(p));tot++;const right=r.best.mean===s.mean;if(right)ok++;else bad.push(`"${s.text}"→${r.best.mean}`);
   if(r.clear>=+(process.env.CLEAR||1.05)){sure++;if(!right)sureWrong++}}
  console.log(tag,`${ok}/${tot} right`,`| sure ${sure}, of them wrong ${sureWrong}`,`| ${((Date.now()-t0)/tot).toFixed(0)} ms each`);console.log("  ",bad.slice(0,12).join("; "))}}
