const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let frames=[], events=[], nodesInLayer;
class Node {
  constructor(tag='',value=''){this.tag=tag;this.children=[];this.parentNode=null;this.style={};this.dataset={};this.attrs={};this.listeners={};this._value=value;this.className='';this.clientWidth=240;this.clientHeight=80;this.clientLeft=2;this.clientTop=2;this.scrollTop=0;this.scrollLeft=0;this.wrap='soft';this.value='';this.classList={add:n=>{if(!this.className.split(' ').includes(n))this.className+=' '+n},remove:n=>{this.className=this.className.split(' ').filter(x=>x!==n).join(' ')}}; }
  get length(){return this._value.length}
  get textContent(){return this._value+this.children.map(n=>n.textContent).join('')}
  set textContent(s){this.replaceChildren();if(this.tag==='#text')this._value=s;else this.appendChild(new Node('#text',s))}
  appendChild(n){if(n.tag==='#fragment'){for(const k of [...n.children])this.appendChild(k);return n;}if(n.parentNode){n.parentNode.children=n.parentNode.children.filter(x=>x!==n)}n.parentNode=this;this.children.push(n);return n;}
  append(...ns){for(const n of ns)this.appendChild(n)}
  insertBefore(n,b){if(n.parentNode)n.parentNode.children=n.parentNode.children.filter(x=>x!==n);n.parentNode=this;this.children.splice(this.children.indexOf(b),0,n)}
  insertAdjacentElement(_,n){let p=this.parentNode;n.parentNode=p;p.children.splice(p.children.indexOf(this)+1,0,n)}
  replaceChildren(){for(const n of this.children)n.parentNode=null;this.children=[];this._value=''}
  setAttribute(n,v){this.attrs[n]=v}
  addEventListener(n,f){(this.listeners[n]??=[]).push(f)}
  dispatch(n){for(const f of this.listeners[n]||[])f({target:this})}
  focus(){this.focused=true;this.dispatch('focus')}
  setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
  scrollIntoView(){}
  getBoundingClientRect(){const top=this.className==='dbb-bbcheck-layer'?100:98;return {top,left:50,bottom:top+80,right:290,width:240,height:80}}
  querySelector(sel){return this.all(sel)[0]||null;}
  all(sel){const matches=x=>sel.startsWith('.')?x.className.split(' ').includes(sel.slice(1)):x.tag===sel;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.all(sel)]);}
}
function iterateText(root){return root.tag==='#text'?[root]:root.children.flatMap(iterateText);}
const doc={
  createElement:t=>new Node(t), createTextNode:t=>new Node('#text',t), createDocumentFragment:()=>new Node('#fragment'),
  createTreeWalker:root=>{let i=-1;let ns=iterateText(root);return {nextNode(){i++;this.currentNode=ns[i];return i<ns.length}}},
  createRange:()=>({setStart(n,p){this.n=n;this.p=p},setEnd(){},getClientRects(){return [this.getBoundingClientRect()]},getBoundingClientRect(){let layer=this.n;while(layer&&!layer.className.includes('dbb-bbcheck-layer'))layer=layer.parentNode;const ns=iterateText(layer);let txt='';for(const n of ns){if(n===this.n)break;txt+=n.textContent}txt+=this.n.textContent.slice(0,this.p);let visual=0,col=0;for(let i=0;i<txt.length;i++){if(txt[i]==='\n'){visual++;col=0;}else{if(col===18){visual++;col=0}col++;}} if(col===18&&this.n.textContent[this.p]!=='\n'){visual++;col=0}const y=100+2+visual*16-layer.scrollTop;return {top:y,bottom:y+14,left:100+col*8-layer.scrollLeft,height:14}}}),
  fonts:{ready:Promise.resolve()}
};
const c=vm.createContext({console,document:doc,window:{addEventListener(){}},getComputedStyle:()=>({color:'rgb(0, 0, 0)',backgroundColor:'rgb(255, 255, 255)',padding:'2px',paddingLeft:'2px',fontSize:'13px',fontFamily:'monospace',lineHeight:'16px'}),ResizeObserver:class{constructor(cb){this.cb=cb}observe(n){n.observer=this}},NodeFilter:{SHOW_TEXT:4},requestAnimationFrame:cb=>{frames.push(cb);return frames.length},setTimeout});
vm.runInContext(fs.readFileSync('src/content/bbcode.js','utf8'),c);vm.runInContext(fs.readFileSync('src/content/content.js','utf8').replace(/\binit\(\);\s*$/,''),c);
let count=0;
function test(name,fn){fn();count++;console.log('PASS',name)}
Object.defineProperty(Node.prototype,'parentElement',{get(){return this.parentNode}});
Node.prototype.dispatchEvent=function(e){this.dispatch(e.type)};
c.Event=class{constructor(type){this.type=type}};
doc.defaultView={ResizeObserver:c.ResizeObserver};
for(const name of ["folding","preview"]) vm.runInContext(fs.readFileSync("src/content/"+name+".js","utf8"),c);
function toolbar(text,a,b,opts={quickMsgBBtags:true,quickMsgSmiles:false}){
 const form=new Node('form'),ta=new Node('textarea');form.appendChild(ta);ta.value=text;ta.setSelectionRange(a,b);
 c.addQuickSmilesAndTags(ta,opts);
 return {ta,form,btn:form.all("button").find(b=>b.textContent==="Spoiler")};
}
test('Spoiler after Hide wraps selection',()=>{
 const {form,ta,btn}=toolbar('one two',4,7);assert.equal(form.all('button').at(-2).textContent,"Hide");assert.equal(btn.type,'button');btn.dispatch("click");assert.equal(ta.value,'one [spoiler]two[/spoiler]');
 assert.equal(c.DrobbekBB.checkTags(ta.value).length,0);
});
test('Spoiler empty insertion caret',()=>{const {ta,btn}=toolbar('abc',2,2);btn.dispatch("click");assert.equal(ta.value,'ab[spoiler][/spoiler]c');assert.equal(ta.selectionStart,11)});
test('toolbar options independent',()=>{assert.equal(toolbar('',0,0).form.all('.dbb-smiles').length,0);assert.equal(toolbar('',0,0,{quickMsgSmiles:true,quickMsgBBtags:false}).btn,undefined)});
test('spoiler nested preview and safe text',()=>{
 const p=c.DrobbekPreview.render(doc,'[spoiler][b]abc[/b]<script>[/spoiler]');assert.equal(p.all('summary')[0].textContent,'Spoiler');assert.equal(p.all('strong')[0].textContent,'abc');assert.equal(p.all('script').length,0);
});
test('literal code not parsed as spoiler',()=>assert.equal(c.DrobbekPreview.render(doc,'[code][spoiler]x[/spoiler][/code]').all('details').length,0));
const F=c.DrobbekFolding;
function block(h){
 const root=new Node('div'),b=new Node('div');root.appendChild(b);b.ownerDocument=doc;b.getBoundingClientRect=()=>({height:h});b.textContent="hello";return b;
}
test('short block unchanged',()=>{const a=F.attach(block(299),"code",300);assert.ok(a.button.hidden);assert.equal(a.box.style.maxHeight,"none")});
test('long block toggles with original content intact',()=>{const b=block(600),a=F.attach(b,'quote',240);assert.equal(a.box.style.maxHeight,'240px');a.button.dispatch("click");assert.equal(a.box.style.maxHeight,'none');assert.equal(a.button.textContent,'Sbalit citaci');a.button.dispatch("click");assert.equal(a.box.children[0],b);assert.equal(a.box.style.maxHeight,'240px');assert.equal(b.textContent,'hello')});
test('resizing and keyboard focus',()=>{const b=block(90),a=F.attach(b,'code',200);b.getBoundingClientRect=()=>({height:300});b.observer.cb();assert.equal(a.button.hidden,false);a.box.dispatch("focusin");assert.equal(a.box.style.maxHeight,'none')});
test('classic quote excludes locked table',()=>{const table={querySelector:()=>true};const cell={tagName:"TD",parentElement:{cells:[{}]},closest:s=>s==="table"?table:null};const body={contains:()=>true};assert.equal(F.target(cell,body),null);table.querySelector=()=>null;assert.equal(F.target(cell,body),table)});
test('independent CODE and quote switches',()=>{
 for(const mode of ["code","quote"]){
  const blocks=["code","quote"].map(t=>{const b=block(500);b.matches=()=>t==="code";b.closest=()=>null;return b});
  F.install(doc,{foldQuotes:mode==="quote",foldCode:mode==="code",foldHeight:250},[{classic:true,body:{querySelectorAll:()=>blocks}}]);
  assert.equal(blocks[0].parentNode.className==="dbb-fold-box",mode==="code");assert.equal(blocks[1].parentNode.className==="dbb-fold-box",mode==="quote");
 }
});
let receive,changed;const icons={};
c.browser={browserAction:{setIcon({tabId,path}){icons[tabId]=path},setTitle(){}},runtime:{getManifest:()=>JSON.parse(fs.readFileSync("src/manifest.json","utf8")),onMessage:{addListener:fn=>receive=fn}},tabs:{onUpdated:{addListener:fn=>changed=fn}}};
vm.runInContext(fs.readFileSync("src/version.js","utf8"),c);
vm.runInContext(fs.readFileSync("src/toolbar-state.js","utf8"),c);
test('per-tab icon reset on navigation',()=>{for(const id of [1,2])receive({type:"drobbekPageState",active:true},{frameId:0,tab:{id}});changed(1,{status:"loading"});assert.equal(icons[1],"icons/icon_off.png");assert.equal(icons[2],"icons/icon_on.png")});
test('subframes ignored',()=>{receive({type:"drobbekPageState",active:true},{frameId:1,tab:{id:3}});assert.equal(icons[3],undefined)});
console.log(count+" new tests passed");
