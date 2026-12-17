import fs from "node:fs"; import {tts,resample} from "./lib.mjs";
const N=["one","two","three","four","five","six","seven","eight","nine","ten"];const ADD=["step","left","right","pick up","repeat"];
let seed=11; const r=(n)=>{seed=(seed*48271)%2147483647;return seed%n}; const pick=(a)=>a[r(a.length)];const num=()=>{const i=r(10);return {say:N[i],n:i+1}};
const forms=[
 ()=>{const a=pick(ADD);return {text:a,mean:{"pick up":"grab"}[a]||a}},
 ()=>{const a=pick(["step","repeat"]),x=num();return {text:`${a} ${x.say}`,mean:`${a} ${x.n}`}},
 ()=>{const x=num(),y=num();return {text:`change ${x.say} to ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num(),y=num();return {text:`move ${x.say} after ${y.say}`,mean:`move ${x.n} ${y.n}`}},
 ()=>{const x=num();return {text:`delete ${x.say}`,mean:`delete ${x.n}`}},
 ()=>{const x=num(),y=num();return {text:`on line ${x.say} change to ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num(),a=pick(["step","repeat"]),y=num();return {text:`on line ${x.say} change ${a} to ${y.say}`,mean:`change ${x.n} ${y.n}`}},
 ()=>{const x=num();return {text:`on line ${x.say} delete`,mean:`delete ${x.n}`}},
 ()=>{const x=num(),a=pick(ADD);return {text:`on line ${x.say} insert ${a}`,mean:`insert ${x.n} ${({"pick up":"grab"})[a]||a}`}},
 ()=>{const x=num(),y=num();return {text:`on line ${x.say} insert step ${y.say}`,mean:`insert ${x.n} step ${y.n}`}},
];
const en=[];for(let i=0;i<60;i++)en.push(forms[i%forms.length]());fs.writeFileSync("wh/en.json",JSON.stringify(en));
const sk=JSON.parse(fs.readFileSync("s/list.json"));fs.writeFileSync("wh/sk.json",JSON.stringify(sk));
fs.writeFileSync("wh/en.txt",en.map(s=>s.text).join("\n"));
function wav(p,x){const b=Buffer.alloc(44+x.length*2);b.write("RIFF",0);b.writeUInt32LE(36+x.length*2,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(x.length*2,40);x.forEach((v,i)=>b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));fs.writeFileSync(p,b)}
const [k,n]=process.argv.slice(2).map(Number);let job=0;fs.mkdirSync("wh/a",{recursive:true});
const VO={sk:{lili:["sk_SK-lili-medium",1.05,1],child:["sk_SK-lili-medium",1.2,1.2],ljs:["en_US-ljspeech-medium",1.05,1]},en:{ljs:["en_US-ljspeech-medium",1.05,1],lilien:["sk_SK-lili-medium",1.05,1]}};
for(const [lang,list] of [["sk",sk],["en",en]])for(const [i,s] of list.entries())for(const [tag,[v,p,up]] of Object.entries(VO[lang])){if(job++%n!==k)continue;const f=`wh/a/${lang}-${tag}-${i}.wav`;if(!fs.existsSync(f))wav(f,resample(await tts(v,lang==="sk"?"sk":"en-us",s.text+".",p),up))}
console.log(k,"done");
