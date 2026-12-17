import fs from "node:fs"; const K=new URL("../../", import.meta.url).href+"packages/mse-voicekit/mse_voicekit/web/";
const {makeBook,understand}=await import(K+"compare.js"); const {unpack}=await import(K+"ready.js");
const words=JSON.parse(fs.readFileSync(new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")+"packages/mse-voicekit/mse_voicekit/web/words.json","utf8"));
const S=768; const load=(l,t,id)=>{try{const d=new Float32Array(new Uint8Array(fs.readFileSync(`f/${l}-${t}-${id}.bin`)).buffer);return {frames:d.length/S,size:S,data:d}}catch{return null}};
const T={sk:["ljs_1.1_1","ljs_1.35_1.22","ljs_1_1","lili_1.1_1","lili_1.35_1.22"],en:["David_0_1","David_-3_1","David_-3_1.25","Zira_0_1","Zira_-3_1","Zira_-3_1.25","lili_1.1_1"]};
const NUM=new Set(["1","2","3","4","5","6","7","8","9","10"]);
for(const {language:l,commands} of words){const P=unpack(JSON.parse(fs.readFileSync(`${new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")}packages/mse-voicekit/mse_voicekit/web/examples/${l}.json`)),new Uint8Array(fs.readFileSync(`${new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")}packages/mse-voicekit/mse_voicekit/web/examples/${l}.bin`)).buffer);
 const list=commands.flatMap(c=>P.words[c.say].map(sound=>({id:c.id,sound})));const book=makeBook({},()=>true,{mean:P.mean,list});
 const g=Object.fromEntries(commands.map(c=>[c.id,c.group]));
 // what is allowed: a level with step/left/right/grab/repeat/if/while/say/jump + actions; questions; numbers
 const start=commands.filter(c=>c.group==="command"&&!["swing","climb","slide","hide","roar","push","smash","sprint","drink","charge","fly","stretch","gallop","swim"].includes(c.id)).map(c=>c.id);
 const only=(id)=>NUM.has(id)?[...NUM,"undo","stop"]:g[id]==="question"?["blocked","here","ahead","not","undo","stop"]:start;
 for(const t of T[l]){const c={match:0,wrong:0,unsure:0,none:0,later:0};const bad=[];for(const {id,say} of commands){if(id==="guard"||(!only(id).includes(id)))continue;const f=load(l,t,id.replace(/^(\w+)$/,"$1"));if(!f)continue;
  const r=understand(book,f,only(id));const k=r.status==="match"&&r.id!==id?"wrong":r.status;c[k]++;if(k!=="match")bad.push(`${say}:${k}${r.id?"→"+commands.find(x=>x.id===r.id).say:""}`)}
  console.log(l,t.padEnd(15),JSON.stringify(c),bad.join(" "))}}
