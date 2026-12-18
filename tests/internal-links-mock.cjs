/* SPDX-License-Identifier: MPL-2.0 */
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const ctx=vm.createContext({URL,TextDecoder,AbortController,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync("src/content/internal-links.js","utf8"),ctx);
const I=ctx.DrobbekInternalLinks;
let count=0;
async function test(name,fn){await fn();count++;console.log("PASS",name);}
const base="https://www.warforum.xyz/viewtopic.php?t=7&start=45";
const target=n=>"https://www.warforum.xyz/viewtopic.php?t="+n;
const parse=s=>({title:s.match(/<title>(.*)<\/title>/s)[1].replace(/&amp;/g,"&").replace(/&lt;/g,"<")});
class Link{
  constructor(href,text=href,skip=false){
    this.href=href;this.text=text;this.blocked=skip;this.attrs={href};this.isConnected=true;
    this.nodeType=1;this.style={};
  }
  get textContent(){return this.text;}
  set textContent(s){this.text=s;}
  get firstChild(){return {nodeType:3,nodeValue:this.text,textContent:this.text,length:this.text.length};}
  get childNodes(){return [this.firstChild];}
  getAttribute(k){return this.attrs[k]??null;}
  setAttribute(k,v){this.attrs[k]=v;}
  closest(){return this.blocked?this:null;}
}
function page(links,extra=[]){
 const body={querySelectorAll:()=>links,childNodes:links,nodeType:1};
 for(const a of links)a.parentElement=body;
 const handlers={};
 const doc={title:"Aktuální téma  Zobrazit téma - W.A.R. fórum",defaultView:{
   getComputedStyle:n=>({display:n.style?.display||"block",visibility:"visible"}),
   addEventListener:(type,fn)=>{handlers[type]=fn},removeEventListener:type=>delete handlers[type]
 }};
 return {doc,posts:[{classic:true,body},...extra],handlers,body};
}
function response(url,b,ct="text/html; charset=utf-8",status=200){
 let done=false;
 const cancel=async()=>{};
 return {url,status,ok:status>=200&&status<300,headers:{get:()=>ct},body:{cancel,getReader:()=>({
   read:async()=>done?{done:true}:(done=true,{value:b,done:false}),cancel
 })}};
}
(async()=>{
 await test("canonical same-origin queries for topic, legacy domain, post and pagination",()=>{
   assert.equal(I.target(target(8)+"&start=45#x",base),target(8));
   assert.equal(I.target("http://warforum.cz/viewtopic.php?t=8&sid=abc",base),target(8));
   assert.equal(I.target("/viewtopic.php?t=8&p=90#90",base),"https://www.warforum.xyz/viewtopic.php?p=90");
 });
 await test("reject external hosts, ambiguous IDs, credentials, ports and actions",()=>{
   for(const u of ["https://evil.test/viewtopic.php?t=8","https://warforum.xyz.evil.test/viewtopic.php?t=8","https://user@warforum.xyz/viewtopic.php?t=8","https://warforum.xyz:8080/viewtopic.php?t=8","/posting.php?t=8","/viewtopic.php?t=8&t=9","/viewtopic.php?t=0","/viewtopic.php?t=8&mode=delete","/viewtopic.php?t=8&redirect=https://evil.test","javascript:alert(1)","/viewtopic.php?p=-1"])
     assert.equal(I.target(u,base),null,u);
   assert.equal(I.target(target(8),"https://evil.test/viewtopic.php?t=7"),null);
 });
 await test("title form from saved Warforum pages and login/error rejection",()=>{
   assert.equal(I.title("České téma  Zobrazit téma - W.A.R. fórum\n\t"),"České téma");
   for(const t of ["Přihlášení - W.A.R. fórum","Informace - W.A.R. fórum","Access denied","W.A.R. fórum"])
     assert.equal(I.title(t),"");
 });
 await test("UTF-8 and Windows-1250 with Czech title and HTML entities",()=>{
   const utf=Buffer.from("<title>České téma &amp; test Zobrazit téma - W.A.R. fórum</title>");
   const cp=Buffer.from("<meta charset=Windows-1250><title>\xC8esk\xE9 t\xE9ma Zobrazit t\xE9ma - W.A.R. f\xF3rum</title>","latin1");
   assert.equal(I.decodeTitle(utf,"text/html; charset=utf-8",parse),"České téma & test");
   assert.equal(I.decodeTitle(cp,"text/html",parse),"České téma");
 });
 await test("fetch parses head only, sends no sensitive query or cross-origin redirect",async()=>{
   let args;
   const bytes=Buffer.from("<meta charset=Windows-1250><title>\xC8esk\xE9 t\xE9ma Zobrazit t\xE9ma - W.A.R. f\xF3rum</title></head><img src='https://evil.test/a'>","latin1");
   const name=await I.fetchTitle(target(8),undefined,async(u,o)=>{args=o;return response(u,bytes,"text/html")},s=>{
     assert.ok(!s.includes("<img"));return parse(s);
   });
   assert.equal(name,"České téma");assert.equal(args.redirect,"error");assert.equal(args.credentials,"same-origin");
 });
 await test("HTTP failures, non-HTML, changed response URL and login page do not rename",async()=>{
   const b=Buffer.from("<title>Test Zobrazit téma - W.A.R. fórum</title>");
   for(const res of [response(target(8),b,"text/html",404),response(target(8),b,"image/png"),response(target(9),b),response(target(8),Buffer.from("<title>Přihlášení</title>"))])
     assert.equal(await I.fetchTitle(target(8),undefined,async()=>res,parse),"");
   assert.equal(await I.fetchTitle(target(8),undefined,async()=>response(target(8),b,"text/html",429),parse),null);
 });
 await test("only bare visible links, dedup and current topic; preserve href and exact quote text",async()=>{
   const a=new Link(target(8)),b=new Link("http://warforum.cz/viewtopic.php?t=8"),c=new Link(target(7));
   const named=new Link(target(8),"existující název"),code=new Link(target(9),target(9),true),img=new Link(target(9));Object.defineProperty(img,"childNodes",{value:[{nodeType:1}]});Object.defineProperty(img,"firstChild",{value:{nodeType:1}});
    img.text="";const ext=new Link("https://example.test/viewtopic.php?t=9"),hidden=new Link(target(11));hidden.style.display="none";
   const links=[a,b,c,named,code,img,ext,hidden];const p=page(links);
   let fetched=[];
   const changed=await I.install(p.doc,{},p.posts,base,async u=>{fetched.push(u);return "<název> & titulek";},async()=>{});
   assert.equal(changed,3);assert.deepEqual(fetched,[target(8)]);
   assert.equal(a.textContent,"<název> & titulek");assert.equal(a.attrs.href,target(8));assert.equal(a.attrs.title,target(8));
   assert.equal(I.originalLabel(a),target(8));assert.equal(I.originalLabel(b),b.href);assert.equal(c.textContent,"Aktuální téma");
   assert.equal(named.textContent,"existující název");assert.equal(code.textContent,code.href);
   assert.equal(img.textContent,"");assert.equal(hidden.textContent,hidden.href);assert.equal(ext.textContent,ext.href);
   assert.equal(I.originalText(p.body),links.map(l=>I.originalLabel(l)??l.textContent).join(""));
 });
 await test("truncated matching URL is recognized; manual labels and disabled mode unchanged",async()=>{
   const a=new Link(target(12345),"https://www.warforum.xyz/...12345"),b=new Link(target(12345),"https://www.warforum.xyz/...54321");
   assert.equal(I.rawLabel(a,base),true);assert.equal(I.rawLabel(b,base),false);
   const p=page([a,b]);
   assert.equal(await I.install(p.doc,{internalLinkNames:false},p.posts,base,()=>{throw Error("unexpected request")}),0);
 });
 await test("one failed title keeps original and other targets still work",async()=>{
   const a=new Link(target(8)),b=new Link(target(9)),p=page([a,b]);
   assert.equal(await I.install(p.doc,{},p.posts,base,async(u)=>u===target(8)?"":"Další",async()=>{}),1);
   assert.equal(a.textContent,a.href);assert.equal(b.textContent,"Další");
 });
 await test("max requests and rate limit stop",async()=>{
   const links=Array.from({length:30},(_,i)=>new Link(target(100+i)));let requests=0;
   let p=page(links);
   assert.equal(await I.install(p.doc,{},p.posts,base,async()=>{requests++;return "Téma"},async()=>{}),24);
   assert.equal(requests,24);
   p=page([new Link(target(40)),new Link(target(41))]);requests=0;
   await I.install(p.doc,{},p.posts,base,async()=>{requests++;return null},async()=>{});
   assert.equal(requests,1);
 });
 await test("pagehide cancels processing and link edits are not overwritten",async()=>{
   const a=new Link(target(8)),b=new Link(target(9)),p=page([a,b]);
   let calls=0;
   assert.equal(await I.install(p.doc,{},p.posts,base,async()=>{calls++;p.handlers.pagehide();return "Test"},async()=>{}),0);
   assert.equal(calls,1);
   const p2=page([a]);assert.equal(await I.install(p2.doc,{},p2.posts,base,async()=>{a.textContent="změněný";return "Test"},async()=>{}),0);
   assert.equal(a.textContent,"změněný");
 });
 console.log(count+" new internal link tests passed (mocked network and DOM)");
})().catch(e=>{console.error(e);process.exitCode=1;});
