/* SPDX-License-Identifier: MPL-2.0 */
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),crypto=require("node:crypto");
const src=path.resolve(__dirname,"../src/content");
const base="https://www.warforum.xyz/";
const prefix="drobbekDraftV1:";
let now=Date.now(),seq=0;
const clock=new Map();
function schedule(fn,delay,interval=0){const id=++seq;clock.set(id,{fn,at:now+delay,interval});return id;}
const cancel=id=>clock.delete(id);
async function drain(){for(let i=0;i<15;i++)await Promise.resolve()}
async function tick(ms){
  const end=now+ms;
  for(;;){
    const due=[...clock.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
    if(!due)break;
    const [key,t]=due;now=t.at;
    if(t.interval)t.at+=t.interval;else clock.delete(key);
    t.fn();await drain();
  }
  now=end;await drain();
}
class Events {
  constructor(){this.listeners={}}
  addEventListener(type,fn){(this.listeners[type]??=new Set()).add(fn)}
  removeEventListener(type,fn){this.listeners[type]?.delete(fn)}
  dispatchEvent(evt){for(const f of this.listeners[evt.type]||[])f(evt);return true;}
}
class Event {constructor(type,opts={}){this.type=type;Object.assign(this,opts)}}
class Node extends Events{
  constructor(doc,tag,value=""){super();this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.value=value;this.children=[];this.parentNode=null;this.className="";this.dataset={};this.attrs={};this.style={};this.hidden=false;this.disabled=false;this._text="";
    this.classList={toggle:(n,on)=>{let a=this.className.split(/\s+/).filter(Boolean).filter(x=>x!==n);if(on)a.push(n);this.className=a.join(" ")}};
  }
  appendChild(n){if(n.tagName==="#FRAGMENT"){for(const k of [...n.children])this.appendChild(k);return n}if(n.parentNode)n.remove();n.parentNode=this;this.children.push(n);return n}
  append(...nodes){for(const n of nodes)this.appendChild(n)}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null}
  replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this._text="";this.append(...nodes)}
  insertAdjacentElement(_,n){const p=this.parentNode;n.parentNode=p;p.children.splice(p.children.indexOf(this)+1,0,n)}
  setAttribute(n,v){this.attrs[n]=String(v)}
  getAttribute(n){return this.attrs[n]??null}
  set textContent(t){this.replaceChildren();this._text=String(t)}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join("")}
  focus(){this.focused=true}
  setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
  all(fn){return this.children.flatMap(n=>[...(fn(n)?[n]:[]),...n.all(fn)])}
  click(){this.dispatchEvent(new Event("click"))}
}
const data={},listeners=new Set();
let failure=false,privateMode=false,confirm=true;
const storage={
  async get(q){const keys=q===null?Object.keys(data):Array.isArray(q)?q:[q];return structuredClone(Object.fromEntries(keys.filter(k=>k in data).map(k=>[k,data[k]])))},
  async set(v){if(failure)throw Error("quota");const changes={};for(const [k,r] of Object.entries(v)){changes[k]={oldValue:data[k],newValue:r};data[k]=structuredClone(r)}
    for(const f of listeners)f(changes,"local");},
  async remove(keys){const changes={};for(const k of Array.isArray(keys)?keys:[keys])if(k in data){changes[k]={oldValue:data[k]};delete data[k]}
    for(const f of listeners)f(changes,"local");}
};
const browser={extension:{get inIncognitoContext(){return privateMode}},storage:{local:storage,onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}}};
const FakeDate=class extends Date {constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
const ctx=vm.createContext({console,browser,URL,crypto:crypto.webcrypto,Date:FakeDate,clearTimeout:cancel,setTimeout:schedule});
for(const f of ["bbcode.js","drafts.js","preview.js"])vm.runInContext(fs.readFileSync(path.join(src,f),"utf8"),ctx);
const D=ctx.DrobbekDrafts, P=ctx.DrobbekPreview;
vm.runInContext(fs.readFileSync(path.join(src,"../topic-index.js"),"utf8"),ctx);
vm.runInContext(fs.readFileSync(path.join(src,"topic-check.js"),"utf8"),ctx);
const I=ctx.DrobbekTopicIndex,C=ctx.DrobbekTopicCheck;
function fixture(url,opts={}){
  const u=new URL(url,base);const quick=u.pathname.endsWith("/viewtopic.php");
  const mode=opts.mode||u.searchParams.get("mode")||"reply";
  const user=opts.user??"Alice";
  const doc=new Events(),win=new Events();Object.assign(win,{confirm:()=>confirm,Event,setTimeout:schedule,clearTimeout:cancel,setInterval:(f,t)=>schedule(f,t,t),clearInterval:cancel});
  doc.defaultView=win;doc.baseURI=u.href;doc.visibilityState="visible";
  doc.createElement=t=>new Node(doc,t);doc.createTextNode=t=>{const n=new Node(doc,"#text");n._text=t;return n};
  doc.createDocumentFragment=()=>new Node(doc,"#fragment");
  const body=new Node(doc,"body"),form=new Node(doc,"form");form.method="post";form.setAttribute("action",opts.action||"posting.php");
  const ta=new Node(doc,"textarea",opts.body??(mode==="editpost"?"original":""));ta.name=quick?"input":"message";ta.form=form;body.appendChild(form);
  const subject=quick?null:new Node(doc,"input",opts.subject??"");if(subject)form.appendChild(subject);
  form.appendChild(ta);
  const auth=new Node(doc,"a");auth.setAttribute("href","login.php?logout=true&sid=secret");auth.textContent=user?"Odhlášení [ "+user+" ]":"";
  doc.querySelectorAll=s=>s.includes(".topnav a[href]")?[auth]:[];
  doc.querySelector=()=>null;
  const fields={mode,t:opts.t??u.searchParams.get("t")??"123",p:u.searchParams.get("p")??"456",f:opts.f??u.searchParams.get("f")??"42"};
  form.querySelector=s=>s.includes('name="subject"')?subject:fields[s.match(/name="(.*?)"/)?.[1]]===undefined?null:{value:fields[s.match(/name="(.*?)"/)[1]]};
  const getCtl=type=>form.all(n=>n.className===type)[0];
  return {url:u.href,doc,win,form,ta,subject,body,install(){this.api=D.install(ta,u.href);return this.api},
    get bar(){return getCtl("dbb-drafts")},get picker(){return getCtl("dbb-drafts-picker")},
    get status(){return getCtl("dbb-drafts-status")?.textContent||form.all(n=>n.className.startsWith("dbb-drafts-status"))[0]?.textContent},
    input(value){ta.value=value;ta.dispatchEvent(new Event("input",{bubbles:true}))},
    button(label){return this.bar.all(n=>n.tagName==="BUTTON"&&n.textContent===label)[0]},
    select(key){this.picker.value=key;this.picker.dispatchEvent(new Event("change"))},
    close(){this.api?.stop()}};
}
const records=()=>Object.entries(data).filter(([k])=>k.startsWith(prefix));
const parts=k=>JSON.parse(decodeURIComponent(k.slice(prefix.length,k.lastIndexOf(":"))));
const scope=(user,kind,target)=>records().filter(([k])=>JSON.stringify(parts(k).slice(1))===JSON.stringify([user,kind,target]));
let count=0;
async function test(name,fn){await fn();count++;console.log("PASS",name);}
const forum=base+"viewforum.php?f=42", posting=base+"posting.php?mode=newtopic&f=42";
const sender=(url,extras={})=>({url,frameId:0,tab:{incognito:false},...extras});
const add=(topics,sourceUrl=forum,user="Alice")=>I.handle({type:"topicIndexAdd",topics,sourceUrl,user},sender(forum),storage,now);
const read=(url=posting,user="Alice")=>I.handle({type:"topicIndexRead",user},sender(url),storage,now);
const sample=(title,id)=>({title,href:"viewtopic.php?t="+id+"&sid=secret#p33"});
const key=I.scope(I.page(forum),"Alice");
async function main(){
 await test("same normalized name: Czech diacritics, punctuation and Roman numeral equivalence",()=>{
  assert.equal(I.normalize("Žlutý-kůň IV"),"zluty kun 4");
  assert.equal(I.normalize("Žlutý-kůň IV"),I.normalize("ZLUTY KUN 4"));
 });
 await test("Unicode titles preserve non-Latin letters",()=>assert.equal(I.normalize("日本語：題名"),"日本語 題名"));
 await test("exact title first, similar typo candidate but unrelated omitted",()=>{
  const results=I.rank("Zlutý kůň IV",[{title:"Žlutý kůň 4",id:"1",seen:now},{title:"Žlutý kon 4",id:"2",seen:now},{title:"Město robotů",id:"3",seen:now}]);
  assert.equal(results[0].id,"1");assert.equal(results[0].score,100);assert.equal(results[1].id,"2");assert.equal(results.length,2);
 });
 await test("subtitle and year variations are candidates not duplicate certainty",()=>{
  const r=I.rank("Modrá planeta 2020",[{title:"Modrá planeta 2021",id:"1"}]);assert.ok(r[0].score<100 && r[0].score>=65);
 });
 await test("URL parser refuses wrong origin, wrong page and conflicting IDs",()=>{
  for(const u of ["https://evil.test/viewforum.php?f=42",base+"viewforum.php?f=42&f=7",base+"posting.php?mode=editpost&f=42",base+"viewforum.php?f=0",base+"viewforum.php?f=foo"]) assert.equal(I.page(u),null);
 });
 await test("relative topic links validated and session IDs stripped from stored row",()=>{
  const t=I.topic(" Title ","viewtopic.php?t=012&sid=secret",base);assert.equal(t.id,"12");assert.equal(t.title,"Title");assert.equal(t.href,undefined);
  for(const u of ["javascript:alert(1)","https://evil.test/viewtopic.php?t=1","viewtopic.php?t=1&t=2","/other/viewtopic.php?t=1"])assert.equal(I.topic("Title",u,base),null);
 });
 await test("visited forum page populates index, no query text stored",async()=>{
  assert.equal((await add([sample("Žlutý kůň IV",1),sample("Modrá planeta 2020",2)])).count,2);
  assert.equal((await read()).rows.length,2);assert.ok(!JSON.stringify(data).includes("sid=secret"));
 });
 await test("subsequent scan updates same ID and retains previously seen pages",async()=>{
  await add([sample("Žlutý kůň V",1),sample("Nové téma",3)]);
  const rows=(await read()).rows;assert.equal(rows.length,3);assert.equal(rows.find(r=>r.id==="1").title,"Žlutý kůň V");
 });
 await test("account and section isolation",async()=>{
  assert.equal((await read(posting,"Bob")).rows.length,0);
  assert.equal((await read(posting.replace("f=42","f=7"))).rows.length,0);
 });
 await test("moderator harvest subforum index placed in target section",async()=>{
  await add([sample("Podsekce",9)],forum.replace("f=42","f=7"));
  assert.equal((await read(posting.replace("f=42","f=7"))).rows[0].id,"9");
  assert.equal((await read()).rows.length,3);
 });
 await test("incognito, subframes, foreign harvest and invalid users refused",async()=>{
  const msg={type:"topicIndexAdd",topics:[sample("Unexpected",15)],user:"Alice",sourceUrl:forum};
  assert.equal((await I.handle(msg,sender(forum,{tab:{incognito:true}}),storage,now)).ok,false);
  assert.equal((await I.handle(msg,sender(forum,{frameId:1}),storage,now)).ok,false);
  assert.equal((await add([sample("x",20)],"https://other.test/viewforum.php?f=1")).ok,false);
  assert.equal((await add([sample("x",20)],forum,"")).ok,false);
 });
 await test("older than 30 days excluded, recent and stale entries distinguishable",()=>{
  const raw={x:{rows:[{id:"1",title:"Old",seen:now-I.TTL},{id:"2",title:"Stale",seen:now-I.STALE-1},{id:"3",title:"New",seen:now}]}};
  assert.equal(I.prune(raw,now).x.rows.length,2);
 });
 await test("index total size bounded, newest entries retained",()=>{
  const raw={x:{rows:Array.from({length:I.MAX_ROWS+10},(_,i)=>({id:String(i+1),title:"T",seen:now-i}))}};
  assert.equal(I.prune(raw,now).x.rows.length,I.MAX_ROWS);
  assert.equal(I.prune(raw,now).x.rows[0].id,"1");
 });
 await test("actual old-style identified subject field, dynamic candidates and safe links",async()=>{
  const a=fixture(posting,{subject:"Žlutý kůň 5"});
  browser.runtime={sendMessage:m=>I.handle(m,sender(posting),storage,now)};
  const api=C.install(a.ta,a.url);assert.ok(api);await drain();
  assert.match(api.panel.textContent,/Možné duplicity/);
  const links=api.panel.all(n=>n.tagName==="A");assert.equal(links[0].href,base+"viewtopic.php?t=1");
  assert.equal(links[0].rel,"noopener noreferrer");
  a.subject.value="Nepodobný název xyz";a.subject.dispatchEvent(new Event("input"));await tick(260);
  assert.match(api.panel.textContent,/nebyla nalezena/);assert.match(api.panel.textContent,/nemusí obsahovat všechna/);
  assert.equal(a.ta.value,"");
  assert.equal(C.install(a.ta,a.url),undefined);
 });
 await test("only new topic mode, authenticated user, non-private session",()=>{
  for(const a of [fixture("posting.php?mode=editpost&p=123"),fixture("posting.php?mode=reply&t=123"),fixture(posting,{user:""}),fixture(posting,{f:"99"})])assert.equal(C.install(a.ta,a.url),undefined);
  privateMode=true;const a=fixture(posting);assert.equal(C.install(a.ta,a.url),undefined);privateMode=false;
 });
 await test("clear index only for current section and account, retains other section",async()=>{
  const a=fixture(posting);const api=C.install(a.ta,a.url);await drain();
  const button=api.panel.all(n=>n.tagName==="BUTTON")[0];
  confirm=false;button.click();await drain();assert.equal((await read()).rows.length,3);
  confirm=true;button.click();await drain();assert.equal((await read()).rows.length,0);
  assert.match(api.panel.textContent,/index této sekce je zatím prázdný/);
  assert.equal((await read(posting.replace("f=42","f=7"))).rows.length,1);
 });
 await test("content listing collection and storage path",async()=>{
  const a=fixture(forum);
  const link=new Node(a.doc,"a");link.textContent="Název z výpisu";link.setAttribute("href","viewtopic.php?t=44&sid=secret");
  const original=a.doc.querySelectorAll;a.doc.querySelectorAll=s=>s==="a.topictitle[href]"?[link]:original(s);
  browser.runtime={sendMessage:m=>I.handle(m,sender(forum),storage,now)};
  await C.record(a.doc,forum);assert.equal((await read()).rows[0].id,"44");
 });
 console.log(count+" new topic index/similarity/UI tests passed (mocked DOM and storage)");
}
main().catch(e=>{console.error(e);process.exitCode=1});
