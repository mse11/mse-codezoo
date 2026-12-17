// test sentences and extra word templates (lili, as the shipped examples)
import fs from "node:fs"; import {tts,resample,feats} from "./lib.mjs";
const N=["jeden","dva","tri","štyri","päť","šesť","sedem","osem","deväť","desať"]; const ADD=["krok","vľavo","vpravo","zober","opakuj"];
let seed=7; const r=(n)=>{seed=(seed*48271)%2147483647;return seed%n}; const pick=(a)=>a[r(a.length)];
const num=()=>{const i=r(10);return {say:i===0&&r(2)?"jedna":i===1&&r(2)?"dve":N[i],n:i+1}};
const forms=[
 ()=>{const a=pick(ADD);return {text:a,mean:`${a}`}},
 ()=>{const a=pick(["krok","opakuj"]),x=num();return {text:`${a} ${x.say}`,mean:`${a} ${x.n}`}},
 ()=>{const x=num(),y=num();return {text:`zmeň ${x.say} na ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num(),y=num();return {text:`presuň ${x.say} za ${y.say}`,mean:`move ${x.n} ${y.n}`}},
 ()=>{const x=num();return {text:`vymaž ${x.say}`,mean:`delete ${x.n}`}},
 ()=>{const x=num(),y=num();return {text:`na riadku ${x.say} zmeň na ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num(),a=pick(["krok","opakuj"]),y=num();return {text:`na riadku ${x.say} zmeň ${a} na ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num();return {text:`na riadku ${x.say} vymaž`,mean:`delete ${x.n}`}},
 ()=>{const x=num(),a=pick(ADD);return {text:`na riadku ${x.say} vlož ${a}`,mean:`insert ${x.n} ${a}`}},
 ()=>{const x=num(),y=num();return {text:`na riadku ${x.say} vlož krok ${y.say}`,mean:`insert ${x.n} krok ${y.n}`}},
];
const sents=[];for(let i=0;i<80;i++)sents.push(forms[i%forms.length]());
fs.mkdirSync("s",{recursive:true});fs.writeFileSync("s/list.json",JSON.stringify(sents));
const save=(p,f)=>fs.writeFileSync(p,JSON.stringify({frames:f.frames,data:Array.from(f.data,v=>+v.toFixed(4))}));
const [k,n]=process.argv.slice(2).map(Number);let job=0;
// extra words for the templates, five ways as the build script
for(const w of ["na","za","riadku","vlož","jedna","dve"])for(const [p,up] of [[1,1],[1.3,1],[0.85,1],[1.25,1.15],[1.45,1.3]]){if(job++%n!==k)continue;const f=`s/w-${w}-${p}-${up}.json`;if(!fs.existsSync(f))save(f,await feats(resample(await tts("sk_SK-lili-medium","sk",w+".",p),up)))}
const VO={lili:["sk_SK-lili-medium",1.05,1],child:["sk_SK-lili-medium",1.2,1.2],ljs:["en_US-ljspeech-medium",1.05,1]};
for(const [i,s] of sents.entries())for(const [tag,[v,p,up]] of Object.entries(VO)){if(job++%n!==k)continue;const f=`s/${tag}-${i}.json`;if(!fs.existsSync(f))save(f,await feats(resample(await tts(v,"sk",s.text+".",p),up)))}
console.log(k,"done");
