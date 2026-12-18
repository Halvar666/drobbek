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
  insertAdjacentElement(_,n){const p=this.parentNode;n.parentNode=p;p.children.splice(p.children.indexOf(this),0,n)}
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
  const fields={mode,t:opts.t??u.searchParams.get("t")??"123",p:u.searchParams.get("p")??"456",f:u.searchParams.get("f")??"42"};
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
async function main(){
 let a,b,oldKey;
 await test("quick reply saves exact Czech text and invalid BBCode, excludes session/pagination",async()=>{
   a=fixture("viewtopic.php?t=123&start=0&sid=secret");a.install();await drain();
   a.input("[b]Příspěvek\n[/img");await tick(450);
   assert.equal(scope("Alice","reply","123").length,1);[oldKey]=scope("Alice","reply","123")[0];
   assert.equal(data[oldKey].body,"[b]Příspěvek\n[/img");assert.equal(data[oldKey].subject,null);assert.ok(!oldKey.includes("sid"));
 });
 await test("same topic reopened: never restore automatically; manual restore retains exact BBCode",async()=>{
   b=fixture("viewtopic.php?t=123&start=20&sid=different");b.install();await drain();
   assert.equal(b.ta.value,"");assert.equal(b.picker.children.length,1);
   b.button("Obnovit").click();await drain();
   assert.equal(b.ta.value,data[oldKey].body);assert.ok(b.ta.focused);assert.equal(scope("Alice","reply","123").length,1);
 });
 await test("concurrent editors save different records",async()=>{
   b.input("second");await tick(450);assert.equal(scope("Alice","reply","123").length,2);
   assert.equal(data[oldKey].body,"[b]Příspěvek\n[/img");
   a.input("first");await tick(450);assert.equal(data[oldKey].body,"first");
   assert.ok(scope("Alice","reply","123").some(([,r])=>r.body==="second"));
 });
 await test("restore can be canceled and keeps previous work intact after later editing",async()=>{
   confirm=false;b.select(oldKey);b.button("Obnovit").click();await drain();assert.equal(b.ta.value,"second");
   confirm=true;b.button("Obnovit").click();await drain();assert.equal(b.ta.value,"first");
   b.input("third");await tick(450);assert.equal(scope("Alice","reply","123").length,3);
   assert.ok(scope("Alice","reply","123").some(([,r])=>r.body==="second"));assert.equal(data[oldKey].body,"first");
 });
 await test("reopen full reply shares topic draft without erasing its subject",async()=>{
   const p=fixture("posting.php?mode=reply&t=123",{subject:"current subject"});p.install();await drain();
   p.select(oldKey);p.button("Obnovit").click();await drain();assert.equal(p.ta.value,"first");assert.equal(p.subject.value,"current subject");p.close();
 });
 await test("account, topic, new topic and edit contexts are separated",async()=>{
   for (const [u,o] of [["viewtopic.php?t=123",{user:"Bob"}],["viewtopic.php?t=124",{}],["posting.php?mode=newtopic&f=42",{}],["posting.php?mode=editpost&p=456",{}]]){
     const x=fixture(u,o);x.install();await drain();assert.equal(x.picker.children.length,0);x.close();
   }
 });
 await test("guest, private messages, mismatching topic IDs, private context and invalid form excluded",async()=>{
   for(const [u,o] of [["viewtopic.php?t=123",{user:""}],["privmsg.php?mode=reply",{action:"privmsg.php"}],["viewtopic.php?t=123",{t:"999"}],["viewtopic.php?t=123",{action:"https://other.test/posting.php"}]]){
     const x=fixture(u,o); assert.equal(x.install(),null);
   }
   privateMode=true;assert.equal(fixture("viewtopic.php?t=123").install(),null);privateMode=false;
 });
 await test("new topic saves subject and body and restores both",async()=>{
   const x=fixture("posting.php?mode=newtopic&f=42");x.install();await drain();
   x.subject.value="Nový předmět";x.subject.dispatchEvent(new Event("input"));x.input("Text tématu");await tick(450);
   assert.equal(scope("Alice","new","42")[0][1].subject,"Nový předmět");x.close();
   const y=fixture("posting.php?mode=newtopic&f=42");y.install();await drain();y.button("Obnovit").click();await drain();assert.equal(y.subject.value,"Nový předmět");assert.equal(y.ta.value,"Text tématu");y.close();
 });
 await test("opening an edit never saves or replaces initial original text",async()=>{
   const x=fixture("posting.php?mode=editpost&p=456");x.install();await tick(2200);assert.equal(scope("Alice","edit","456").length,0);
   x.input("changed");await tick(450);x.close();
   const y=fixture("posting.php?mode=editpost&p=456");y.install();await drain();assert.equal(y.ta.value,"original");y.button("Obnovit").click();await drain();assert.equal(y.ta.value,"changed");y.close();
 });
 await test("non-input native toolbar assignments and continuous typing get checkpointed",async()=>{
   const x=fixture("viewtopic.php?t=800");x.install();await drain();x.ta.value="toolbar";await tick(1600);
   assert.equal(scope("Alice","reply","800")[0][1].body,"toolbar");
   for(let i=0;i<12;i++){x.input(x.ta.value+"x");await tick(200)}
   assert.ok(scope("Alice","reply","800")[0][1].body.length>7);x.close();
 });
 await test("immediate pagehide and submit/preview flush; no deletion after submit",async()=>{
   const x=fixture("viewtopic.php?t=900");x.install();await drain();x.input("send");
   x.form.dispatchEvent(new Event("submit",{defaultPrevented:true}));await drain();
   assert.equal(scope("Alice","reply","900")[0][1].body,"send");
   x.input("pagehide");x.win.dispatchEvent(new Event("pagehide"));await drain();assert.equal(scope("Alice","reply","900")[0][1].body,"pagehide");x.close();
 });
 await test("manual erase of own record does not erase editor or recreate until changed",async()=>{
   const x=fixture("viewtopic.php?t=901");x.install();await drain();x.input("delete");await tick(450);
   x.button("Zahodit kopii").click();await drain();await tick(3000);assert.equal(scope("Alice","reply","901").length,0);assert.equal(x.ta.value,"delete");
   x.input("changed");await tick(450);assert.equal(scope("Alice","reply","901").length,1);x.close();
 });
 await test("empty editor keeps previous copy and quota failure exposes error without overwriting",async()=>{
   const x=fixture("viewtopic.php?t=902");x.install();await drain();x.input("keep");await tick(450);
   x.input("");await tick(450);assert.equal(scope("Alice","reply","902")[0][1].body,"keep");
   failure=true;x.input("unwritten");await tick(450);assert.match(x.status,/nepodařilo uložit/);assert.equal(scope("Alice","reply","902")[0][1].body,"keep");
   failure=false;x.input("retry");await tick(450);assert.equal(scope("Alice","reply","902")[0][1].body,"retry");x.close();
 });
 await test("oversize drafts are not truncated or written",async()=>{
   const x=fixture("viewtopic.php?t=903");x.install();await drain();x.input("x".repeat(250001));await tick(450);
   assert.equal(scope("Alice","reply","903").length,0);assert.match(x.status,/přesahuje limit/);x.close();
 });
 await test("expires old drafts only, disabling autoDrafts removes controls and stops saving",async()=>{
   const k=prefix+encodeURIComponent(JSON.stringify([base,"Alice","reply","999"]))+":expired";data[k]={body:"expired",subject:null,updatedAt:now-31*86400000};
   data.unrelated={text:"untouched",updatedAt:0};
   const x=fixture("viewtopic.php?t=500");x.install();await drain();assert.ok(!(k in data));assert.ok(data.unrelated);
   await storage.set({post:{autoDrafts:false}});await drain();assert.equal(x.bar,undefined);x.input("not saved");await tick(3000);
   assert.equal(scope("Alice","reply","500").length,0);assert.equal(a.bar,undefined);assert.equal(b.bar,undefined);
 });
 await test("safe DOM rendering: nested tags, thumbnail, quote, lists, and literal code",async()=>{
   const {doc}=fixture("viewtopic.php?t=1");
   const r=P.render(doc,'[b]tučné [i]kurzíva[/i][/b]\n[quote="Autor"]text[/quote]\n[list][*]a[*]b[/list]\n[code]<script>ignored</script> [b]literal[/b]\n:)[/code]\n[url=https://example.test/][img]https://example.test/x.png[/img][/url]',ctx.DrobbekBB);
   assert.equal(r.all(n=>n.tagName==="EM")[0].textContent,"kurzíva");assert.equal(r.all(n=>n.className==="dbb-qwho")[0].textContent,"Autor");assert.equal(r.all(n=>n.tagName==="LI").length,2);
   assert.equal(r.all(n=>n.tagName==="A")[0].children[0].tagName,"IMG");assert.equal(r.all(n=>n.tagName==="CODE")[0].textContent,"<script>ignored</script> [b]literal[/b]\n:)");assert.equal(r.all(n=>n.tagName==="SCRIPT").length,0);
 });
 await test("injection, javascript/data URLs and credential URLs refused; quote author treated as text",async()=>{
   const {doc}=fixture("viewtopic.php?t=1");
   const r=P.render(doc,'[img]https://x.test/abc"onerror="alert(1)[/img]\n[url=javascript:alert(1)]click[/url]\n[url=https://x.test/"onclick="alert(1)]link[/url]\n[quote="<img src=x onerror=alert(1)>"]<script>alert(1)</script>[/quote]',ctx.DrobbekBB);
   assert.equal(r.all(n=>["A","IMG","SCRIPT"].includes(n.tagName)).length,0);assert.match(r.textContent,/<script>alert\(1\)<\/script>/);assert.equal(P.safeLink("https://a:b@host.test"),null);assert.equal(P.safeLink("data:text/html,x"),null);
 });
 console.log(count+" new draft/preview tests passed (mocked DOM and WebExtension storage, deterministic timer)");
}
main().catch(e=>{console.error(e);process.exitCode=1});
