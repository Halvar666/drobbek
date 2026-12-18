/* SPDX-License-Identifier: MPL-2.0 */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"../src");
const ctx=vm.createContext({console,URL,crypto:crypto.webcrypto,Date,AbortController});
for(const f of ["content/view.js","content/internal-links.js","content/quotes.js","quote-queue.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const Q=ctx.DrobbekQuotes,V=ctx.DrobbekView,Queue=ctx.DrobbekQuoteQueue;
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);
let tests=0;
function test(name,fn){fn();tests++;console.log("PASS",name);}
class Node{
 constructor(doc,tag,attrs={},text=""){
  this.ownerDocument=doc;this.tagName=tag?tag.toUpperCase():undefined;this.nodeType=tag?1:3;this.attrs={...attrs};this.nodeValue=tag?null:text;this.childNodes=[];this.parentElement=null;
  this.dataset={};this.style={};this.offsetWidth=120;this.offsetHeight=30;this.hidden=false;this.disabled=false;this.readOnly=false;this.maxLength=-1;this.value="";this.listeners={};
  this.classList={contains:n=>this.classes().includes(n),add:(...ns)=>{this.className=[...new Set([...this.classes(),...ns])].join(" ")},toggle:(n,on)=>{let b=on===undefined?!this.classList.contains(n):Boolean(on);this.className=this.classes().filter(x=>x!==n).concat(b?[n]:[]).join(" ");return b}};
 }
 classes(){return (this.attrs.class||"").split(/\s+/).filter(Boolean)}
 get className(){return this.attrs.class||""}set className(s){this.attrs.class=s}
 get id(){return this.attrs.id||""}set id(s){this.attrs.id=s}
 get isConnected(){return !!this.ownerDocument&&this.ownerDocument.documentElement.contains(this)}
 get textContent(){return this.nodeType===3?this.nodeValue:this.childNodes.map(n=>n.textContent).join("")}
 set textContent(s){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];if(this.nodeType===3)this.nodeValue=String(s);else this.appendChild(new Node(this.ownerDocument,null,{},String(s)))}
 get length(){return this.nodeType===3?this.nodeValue.length:undefined}
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 get firstChild(){return this.childNodes[0]||null}
 get nextElementSibling(){if(!this.parentElement)return null;return this.parentElement.children[this.parentElement.children.indexOf(this)+1]||null}
 getAttribute(k){return this.attrs[k]??null}
 setAttribute(k,v){this.attrs[k]=String(v)}
 appendChild(n){if(n.parentElement)n.parentElement.childNodes=n.parentElement.childNodes.filter(x=>x!==n);n.parentElement=this;this.childNodes.push(n);return n}
 append(...nodes){for(const n of nodes)this.appendChild(n)}
 replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];this.append(...nodes)}
 insertBefore(n,b){if(n.parentElement)n.parentElement.childNodes=n.parentElement.childNodes.filter(x=>x!==n);n.parentElement=this;const i=this.childNodes.indexOf(b);this.childNodes.splice(i<0?this.childNodes.length:i,0,n);return n}
 insertAdjacentElement(_,n){this.parentElement.insertBefore(n,this)}
 contains(n){for(let p=n;p;p=p.parentElement)if(p===this)return true;return false}
 simple(sel){
  if(this.nodeType!==1)return false;
  const tag=sel.match(/^[a-zA-Z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;
  for(const m of sel.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(m[1]))return false;
  for(const m of sel.matchAll(/\[([\w-]+)(?:=['"]([^'"]+)['"])?\]/g)){if(this.getAttribute(m[1])===null||m[2]&&this.getAttribute(m[1])!==m[2])return false;}
  return true;
 }
 matches(sel){for(const alternative of sel.split(",")){const parts=alternative.trim().split(/\s+/);let cur=this;if(!cur.simple(parts.pop()))continue;let ok=true;while(parts.length){const part=parts.pop();let p=cur.parentElement;while(p&&!p.simple(part))p=p.parentElement;if(!p){ok=false;break;}cur=p;}if(ok)return true;}return false}
 closest(s){for(let p=this;p;p=p.parentElement)if(p.matches(s))return p;return null}
 querySelectorAll(sel){const out=[];function visit(n){for(const c of n.children){if(c.matches(sel))out.push(c);visit(c)}}visit(this);return out}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
 getClientRects(){return this.isConnected && this.style.display!=="none"?[{}]:[]}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}
 dispatchEvent(evt){for(const f of this.listeners[evt.type]||[])f(evt);return true;}
 click(){this.dispatchEvent({type:"click"})}
 focus(){this.focused=true}
 setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
 scrollIntoView(){this.scrolled=true}
}
function doc(){
 const listeners={};const d={};
 d.createElement=t=>new Node(d,t);d.createTextNode=t=>new Node(d,null,{},t);
 d.documentElement=d.createElement("html");d.body=d.createElement("body");d.documentElement.appendChild(d.body);
 d.querySelectorAll=s=>d.documentElement.querySelectorAll(s);d.querySelector=s=>d.documentElement.querySelector(s);
 d.addEventListener=(type,fn)=>(listeners[type]??=[]).push(fn);d.fire=(type)=>{for(const f of listeners[type]||[])f()};
 const win={getComputedStyle:n=>({display:n.style.display||n.attrs.display||"block",visibility:n.style.visibility||"visible",whiteSpace:n.style.whiteSpace||"normal"}),
  Event:class{constructor(type,opts){this.type=type;Object.assign(this,opts)}},
  selection:null,getSelection(){return this.selection},innerWidth:1000,innerHeight:800,
  requestAnimationFrame:cb=>{queueMicrotask(cb);return 1},addEventListener(){},removeEventListener(){},setTimeout:()=>1,clearTimeout(){},confirm:()=>true};
 d.defaultView=win;return d;
}
function el(d,tag,attrs={},...children){const n=new Node(d,tag,attrs);for(const c of children)n.appendChild(typeof c==="string"?d.createTextNode(c):c);return n}
function fixture(){
 const d=doc();
 const body=el(d,"div",{class:"content"},"První ",el(d,"b",{},"druhý"),el(d,"br"),"třetí");
 d.body.appendChild(body);return {d,body};
}
function range(body,a,ao,b,bo){
 const offsets=new Map();let at=0;
 function visit(n){
  const start=at;
  if(n.nodeType===3)at+=n.nodeValue.length;else for(const c of n.childNodes)visit(c);
  offsets.set(n,[start,at]);
 }
 visit(body);
 const point=(n,i)=>n.nodeType===3?offsets.get(n)[0]+i:i===n.childNodes.length?offsets.get(n)[1]:offsets.get(n.childNodes[i])[0];
 const from=point(a,ao),to=point(b,bo);
 return {startContainer:a,startOffset:ao,endContainer:b,endOffset:bo,collapsed:from===to,
  intersectsNode:n=>{const p=offsets.get(n);return !!p&&p[1]>from&&p[0]<to},
  comparePoint:(n,i)=>point(n,i)<from?-1:point(n,i)>to?1:0,
  cloneRange(){return this},getBoundingClientRect:()=>({left:200,top:200,bottom:225})};
}
test("whole post keeps visible text and BR",()=>{let {body}=fixture();assert.equal(Q.extract(body),"První druhý\ntřetí")});
test("selected range clips first and last text node, not other text",()=>{
 let {body}=fixture();const a=body.childNodes[0],b=body.childNodes[1].firstChild;
 assert.equal(Q.extract(body,range(body,a,2,b,3)),"vní dru");
});
test("selection crossing post boundary rejected",()=>{
 let {d,body}=fixture();const outside=d.createTextNode("other");d.body.appendChild(outside);
 const r={startContainer:body.firstChild,endContainer:outside,collapsed:false};
 assert.equal(Q.rangeWithin(r,body),false);assert.equal(Q.extract(body,r),"");
});
test("hidden nodes, images, signature and moderator/quote controls never copied",()=>{
 const d=doc(),n=el(d,"div",{},"visible ",el(d,"span",{hidden:""},"HIDDEN"),el(d,"span",{display:"none"},"SECOND"),el(d,"img",{src:"https://example.test/hidden",alt:"ALT"}),el(d,"div",{class:"dbb-imgcode-controls"},"IMG → CODE"),el(d,"div",{class:"dbb-quote-tools"},"+ Citace"),el(d,"span",{class:"signature"},"SIGNATURE"),el(d,"span",{"aria-hidden":"true"},"ARIA"),"end");
 d.body.appendChild(n);assert.equal(Q.extract(n),"visible end");
});
test("selected content entirely inside a hidden node rejected",()=>{
 const d=doc(),secret=el(d,"span",{hidden:""},"secret"),n=el(d,"div",{},secret,"public");d.body.append(n);
 assert.equal(Q.extract(n,range(n,secret.firstChild,0,secret.firstChild,6)),"");
});
test("literal tags neutralized even when split across markup; normal brackets kept",()=>{
 const d=doc(),n=el(d,"div",{},"[b",el(d,"span",{},"]"),"hello[/b] [1]");d.body.append(n);
 assert.equal(Q.extract(n),"［b］hello［/b］ [1]");
});
test("whole and partial CODE preserve block markers, never copy invisible href",()=>{
 const d=doc();const code=el(d,"td",{class:"code"},"A\n",el(d,"a",{href:"https://example.test/private"},"shown"),"\nB");
 const n=el(d,"div",{},"Intro",code,"outro");d.body.append(n);
 assert.equal(Q.extract(n),"Intro\n[code]\nA\nshown\nB\n[/code]\noutro");
 const a=code.childNodes[1].firstChild,b=code.childNodes[2];
 assert.equal(Q.extract(n,range(n,a,1,b,2)),"[code]\nhown\nB\n[/code]");
});
test("literal closing CODE cannot escape wrapper",()=>{
 const d=doc(),n=el(d,"div",{},el(d,"pre",{},"[/co",el(d,"span",{},"de]"),"\n[b]"));d.body.append(n);
 assert.equal(Q.extract(n),"[code]\n［/code］\n[b]\n[/code]");
});
test("closed details only yields visible summary",()=>{
 const d=doc(),n=el(d,"div",{},el(d,"details",{},el(d,"summary",{},"visible"),el(d,"div",{},"hidden")));d.body.append(n);
 assert.equal(Q.extract(n),"visible");
});
test("oversized quote fails without truncation",()=>{
 const d=doc(),n=el(d,"div",{},"x".repeat(32001));d.body.append(n);assert.equal(Q.extract(n),null);
});
test("author sanitization and insertion preserve existing selection and notify drafts",()=>{
 const d=doc(),ta=el(d,"textarea",{});d.body.append(ta);
 ta.value="ABC DEF";ta.selectionStart=0;ta.selectionEnd=3;let events=0;
 ta.addEventListener("input",()=>events++);
 assert.ok(Q.insert(ta,[{author:'A"[quote]\nB',text:"text"},{author:"C",text:"more"}]));
 assert.ok(ta.value.startsWith('ABC\n[quote="A”［quote］ B"]\ntext\n[/quote]\n\n[quote="C"]'));
 assert.ok(ta.value.endsWith(" DEF"));assert.equal(events,1);assert.ok(ta.focused&&ta.scrolled);
 ta.maxLength=1;const prior=ta.value;assert.equal(Q.insert(ta,[{author:"A",text:"B"}]),false);assert.equal(ta.value,prior);
});
test("post IDs from actual-style nick anchor and modern root only; conflicting IDs rejected",()=>{
 const d=doc(),nick=el(d,"span",{class:"name"},el(d,"a",{id:"123",name:"123"}),"author"),post=el(d,"div",{id:"p456"});
 assert.equal(Q.postId({classic:true,nick}),"123");assert.equal(Q.postId({classic:false,row:post}),"456");
 nick.append(el(d,"a",{id:"999"}));assert.equal(Q.postId({classic:true,nick}),"");
});
const scope=["https://www.warforum.xyz","Alice","123"],sender={url:"https://www.warforum.xyz/viewtopic.php?t=123&start=0",tab:{id:5},frameId:0};
const item=(text="hello",postId="33")=>({author:"Test",postId,text,partial:false});
const call=(q,operation,extra={},sc=scope,sd=sender)=>q.handle({scope:sc,operation,...extra},sd);
test("queue ordered, duplicate-safe, persists across pagination",()=>{
 const q=Queue.createStore();
 assert.equal(call(q,"add",{item:item()}).items.length,1);assert.equal(call(q,"add",{item:item()}).duplicate,true);
 assert.equal(call(q,"add",{item:item("second")}).items.length,2);
 same(call(q,"get",{},scope,{...sender,url:sender.url.replace("start=0","start=20")}).items.map(x=>x.text),["hello","second"]);
});
test("different tabs, accounts, topics and origins isolated; cross-frame/invalid target rejected",()=>{
 const q=Queue.createStore();call(q,"add",{item:item()});
 assert.equal(call(q,"get",{},scope,{...sender,tab:{id:9}}).items.length,0);
 assert.equal(call(q,"get",{},[scope[0],"Bob","123"]).items.length,0);
 const other=[scope[0],scope[1],"124"];
 assert.equal(call(q,"get",{},other,{...sender,url:sender.url.replace("123","124")}).items.length,0);
 assert.equal(call(q,"get",{},other).ok,false);
 assert.equal(call(q,"get",{},scope,{...sender,url:"https://other.test/viewtopic.php?t=123"}).ok,false);
 assert.equal(call(q,"get",{},scope,{...sender,frameId:1}).ok,false);
});
test("remove, consume only inserted IDs, clear, close tab and expiry",()=>{
 let now=100;const q=Queue.createStore(()=>now);
 const a=call(q,"add",{item:item("A")}).items[0],b=call(q,"add",{item:item("B")}).items[1];
 same(call(q,"consume",{ids:[a.id]}).items.map(x=>x.text),["B"]);
 assert.equal(call(q,"remove",{id:b.id}).items.length,0);
 call(q,"add",{item:item("a")});assert.equal(call(q,"clear").items.length,0);
 call(q,"add",{item:item("b")});q.removeTab(5);assert.equal(call(q,"get").items.length,0);
 call(q,"add",{item:item("c")});now+=2*60*60*1000+1;assert.equal(call(q,"get").items.length,0);
});
test("queue limits reject without truncation or eviction",()=>{
 const q=Queue.createStore();assert.equal(call(q,"add",{item:item("x".repeat(32001))}).ok,false);
 for(let i=0;i<20;i++)assert.equal(call(q,"add",{item:item("x"+i)}).ok,true);
 assert.equal(call(q,"add",{item:item("overflow")}).ok,false);assert.equal(call(q,"get").items.length,20);
});
function convert(d,obj){if(typeof obj==="string")return d.createTextNode(obj);const n=el(d,obj.tag,obj.attrs);for(const c of obj.children||[])n.appendChild(convert(d,c));return n}
// The anonymized archived fixture is available in this build workspace;
// if moved, point WARFORUM_FIXTURE to the same sanitized JSON.
const archived=process.env.WARFORUM_FIXTURE||path.resolve(__dirname,"fixtures/warforum-view-fixture.json");
test("all 44 historical post bodies still identifiable; quote text extraction excludes controls",()=>{
 const raw=JSON.parse(fs.readFileSync(archived,"utf8"));
 const d=doc(),tree=convert(d,raw.tree);d.body.appendChild(tree);
 const posts=V.collectPosts(d);assert.equal(posts.length,44);
 for(const p of posts){assert.equal(Q.postContainer(p),p.body);p.body.insertBefore(el(d,"div",{class:"dbb-quote-tools"},"UNIQUE-TOOLBAR"),p.body.firstChild);assert.ok(!Q.extract(p.body)?.includes("UNIQUE-TOOLBAR"))}
});
async function uiTests(){
 const d=doc(), href="https://www.warforum.xyz/viewtopic.php?t=8";
 const link=el(d,"a",{href},href), body=el(d,"div",{class:"content"},"Před ",link," za");
 d.body.append(body);
 await ctx.DrobbekInternalLinks.install(d,{},[{classic:true,body}],"https://www.warforum.xyz/viewtopic.php?t=7",async()=>"Název tématu",async()=>{});
 test("whole and fully selected renamed link quotes preserve original URL",()=>{
   assert.equal(link.textContent,"Název tématu");
   assert.equal(Q.extract(body),"Před "+href+" za");
   assert.equal(Q.extract(body,range(body,link.firstChild,0,link.firstChild,link.textContent.length)),href);
   assert.equal(Q.extract(body,range(body,link.firstChild,0,link.firstChild,5)),"Název");
 });
 const q=Queue.createStore();
 function page(settings,topic="123"){
   const d=doc(),win=d.defaultView;
   const bodyA=el(d,"div",{class:"content"},"Alpha beta gamma"), bodyB=el(d,"div",{class:"content"},"Second reply");
   const postA=el(d,"div",{class:"post",id:"p101"},el(d,"span",{class:"username"},"Alice"),el(d,"div",{class:"postbody"},bodyA));
   const postB=el(d,"div",{class:"post",id:"p102"},el(d,"span",{class:"username"},"Bob"),el(d,"div",{class:"postbody"},bodyB));
   const ta=el(d,"textarea",{name:"message"});
   d.body.append(postA,postB,ta);
   ctx.document=d;ctx.location={href:"https://www.warforum.xyz/viewtopic.php?t="+topic};
   ctx.DrobbekDrafts={identify:()=>({origin:scope[0],user:scope[1],target:topic,kind:"reply"})};
   const sd={...sender,url:ctx.location.href};
   ctx.browser={runtime:{sendMessage:async msg=>q.handle(msg,sd)}};
   Q.install(settings);
   return {d,win,ta,bodyA,bodyB,postA,postB,select(body,start,end){
     const n=body.childNodes.find(x=>x.nodeType===3);
     const r=range(body,n,start,n,end);
     win.selection={rangeCount:1,isCollapsed:false,getRangeAt:()=>r,removeAllRanges(){win.selection=null;d.fire("selectionchange")}};
     d.fire("selectionchange");
   }};
 }
 const wait=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
 const btn=(node,label)=>node.querySelectorAll("button").find(b=>b.textContent===label);
 const a=page({quickQuote:true,selectedQuote:true,multiQuote:true});await wait();
 assert.equal(a.d.querySelectorAll(".dbb-quote-tools").length,2);
 a.ta.value="draft";a.ta.selectionEnd=5;
 a.select(a.bodyA,6,10);await wait();
 const floating=a.d.querySelector(".dbb-quote-float");
 assert.equal(floating.hidden,false);
 btn(floating,"Citovat výběr").click();await wait();
 assert.equal(a.ta.value,'draft\n[quote="Alice"]\nbeta\n[/quote]\n');
 assert.equal(a.win.selection,null);
 console.log("PASS floating selected quote inserts exact selection without overwriting draft");tests++;
 btn(a.bodyA,"+ Citace").click();await wait();
 a.select(a.bodyB,0,6);await wait();
 btn(floating,"+ Citace").click();await wait();
 assert.equal(a.d.querySelector(".dbb-quote-panel").querySelectorAll("li").length,2);
 assert.equal(a.d.querySelector(".dbb-quote-jump").hidden,false);
 console.log("PASS full and partial quotes added to visible queue in correct order");tests++;
 const b=page({quickQuote:true,selectedQuote:true,multiQuote:true});await wait();
 assert.equal(b.d.querySelector(".dbb-quote-panel").querySelectorAll("li").length,2);
 btn(b.d.querySelector(".dbb-quote-panel"),"Vložit citace").click();await wait();
 assert.equal(b.ta.value,'[quote="Alice"]\nAlpha beta gamma\n[/quote]\n\n[quote="Bob"]\nSecond\n[/quote]\n');
 assert.equal(b.d.querySelector(".dbb-quote-panel").querySelectorAll("li").length,0);
 console.log("PASS navigation restores queue and inserts all then consumes them");tests++;
 const c=page({quickQuote:true,selectedQuote:false,multiQuote:false});await wait();
 assert.equal(c.d.querySelector(".dbb-quote-float"),null);
 assert.equal(c.d.querySelector(".dbb-quote-jump"),null);
 btn(c.bodyB,"RQ").click();
 assert.equal(c.ta.value,'[quote="Bob"]\nSecond reply\n[/quote]\n');
 console.log("PASS RQ remains independently available with both new options disabled");tests++;
 console.log(tests+" quote extraction/queue/UI tests passed (structural DOM mock)");
}
uiTests().catch(e=>{console.error(e);process.exitCode=1});
