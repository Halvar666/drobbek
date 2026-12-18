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
function flush(){while(frames.length){let f=frames;frames=[];f.forEach(cb=>cb())}}
function setup(value,opts){let root=new Node('form'),ta=new Node('textarea');ta.form=root;ta.value=value;root.appendChild(ta);c.createBBCodeHighlighter(ta,opts);return {root,ta,gutter:root.querySelector('.dbb-editor-gutter'),layer:root.querySelector('.dbb-bbcheck-layer'),status:root.querySelector('.dbb-bbcheck-status')}}
function numbers(g){return g.all('.dbb-editor-line').map(n=>Number(n.textContent))}
function invalid(g){return g.all('.dbb-editor-line-error').map(n=>Number(n.textContent))}
let n=0;function test(name,fn){fn();n++;console.log('PASS',name)}
test('valid empty editor, native text visible, gutter contains 1',()=>{let {gutter,ta,layer}=setup('',{check:true,lineNumbers:true});assert.deepEqual(numbers(gutter),[1]);assert.equal(layer.style.visibility,'hidden');assert.notEqual(ta.style.color,'transparent')});
test('wrapped long row occupies several visual rows but has one logical number',()=>{let {gutter}=setup('x'.repeat(38)+'\nA\nB',{check:false,lineNumbers:true});assert.deepEqual(numbers(gutter),[1,2,3]);assert.equal(gutter.children[1].style.top,'50px')});
test('blank and trailing lines get separate numbers',()=>{let {gutter}=setup('a\n\n',{check:true,lineNumbers:true});assert.deepEqual(numbers(gutter),[1,2,3])});
test('invalid lines red, scroll reveals a distant row',()=>{let {gutter,ta,status}=setup(Array(30).fill('text').join('\n')+'\n[/img]',{check:true,lineNumbers:true});assert.deepEqual(invalid(gutter),[]);ta.scrollTop=30*16;ta.dispatch('scroll');flush();assert.deepEqual(invalid(gutter),[31]);assert.equal(status.querySelector('.dbb-bbcheck-jump').textContent,'Řádek 31')});
test('jump selects exact tag and recenters editor',()=>{let {ta,status}=setup(Array(30).fill('text').join('\n')+'\n[b]',{check:true,lineNumbers:true});status.querySelector('.dbb-bbcheck-jump').dispatch('click');assert.ok(ta.focused);assert.equal(ta.value.slice(ta.selectionStart,ta.selectionEnd),'[b]');assert.ok(ta.scrollTop>400);flush()});
test('editing repairs error and adds new line',()=>{let {ta,gutter,layer,status}=setup('[b]',{check:true,lineNumbers:true});assert.deepEqual(invalid(gutter),[1]);ta.value='[b]text[/b]\n';ta.dispatch('input');flush();assert.deepEqual(numbers(gutter),[1,2]);assert.equal(status.style.display,'none');assert.equal(layer.style.visibility,'hidden');assert.notEqual(ta.style.color,'transparent')});
test('line numbers without BBCode check',()=>{let {gutter,status,ta}=setup('[/img]\ntext',{check:false,lineNumbers:true});assert.deepEqual(numbers(gutter),[1,2]);assert.deepEqual(invalid(gutter),[]);assert.equal(status.style.display,'none');assert.notEqual(ta.style.color,'transparent')});
test('BBcode check without numbers still navigates',()=>{let {gutter,status,ta}=setup('text\n[b]',{check:true,lineNumbers:false});assert.equal(gutter,null);assert.equal(ta.style.paddingLeft,undefined);status.querySelector('.dbb-bbcheck-jump').dispatch('click');assert.equal(ta.value.slice(ta.selectionStart,ta.selectionEnd),'[b]');flush()});
test('all marked tags accessible when more than three',()=>{let {status}=setup('[/b]\n[/i]\n[/u]\n[/img]\n[/url]',{check:true,lineNumbers:true});assert.equal(status.all('.dbb-bbcheck-jump').length,5);assert.equal(status.querySelector('details').all('.dbb-bbcheck-jump').length,2)});
test('forum toolbar direct assignment detected by form click',()=>{let {root,ta,gutter}=setup('hello',{check:true,lineNumbers:true});ta.value+='\n[b]';root.dispatch('click');flush();assert.deepEqual(invalid(gutter),[2])});
test('malformed closing tag highlight and exact navigation',()=>{let {ta,layer,gutter,status}=setup('line1\n[img]https://example.test/x[/img',{check:true,lineNumbers:true});assert.equal(layer.querySelector('.dbb-bbcheck-error').textContent,'[/img');assert.deepEqual(invalid(gutter),[2]);status.querySelector('.dbb-bbcheck-jump').dispatch('click');assert.equal(ta.value.slice(ta.selectionStart,ta.selectionEnd),'[/img');ta.value+=']';ta.dispatch('input');flush();assert.deepEqual(invalid(gutter),[]);assert.equal(status.style.display,'none')});
test('omitted slash jumps to second rather than first tag',()=>{let {ta,status}=setup('[img]x[img]',{check:true,lineNumbers:true});status.querySelector('.dbb-bbcheck-jump').dispatch('click');assert.equal(ta.selectionStart,6);flush()});
console.log(n+' simulated UI tests passed (mocked layout, not a real browser)');
