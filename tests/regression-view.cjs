const fs=require('node:fs'),assert=require('node:assert/strict');
require('../src/content/view.js');
const V=DrobbekView;
// Small DOM adapter used only for offline structural tests; selectors
// cover the exact simple CSS grammar used by the extension's view module.
class DomNode{
 constructor(tag,attrs={},text=''){this.tagName=tag?tag.toUpperCase():undefined;this.nodeType=tag?1:3;this.attrs={...attrs};this._text=text;this.childNodes=[];this.parentElement=null;
 this.classList={contains:n=>this.classes().includes(n),add:(...ns)=>{this.className=[...new Set([...this.classes(),...ns])].join(' ')},remove:(...ns)=>{this.className=this.classes().filter(n=>!ns.includes(n)).join(' ')},toggle:(n,on)=>{let b=on===undefined?!this.classList.contains(n):Boolean(on);b?this.classList.add(n):this.classList.remove(n);return b}};
 }
 classes(){return (this.attrs.class||'').split(/\s+/).filter(Boolean)}
 get className(){return this.attrs.class||''}set className(s){this.attrs.class=s}
 get id(){return this.attrs.id||''}set id(s){this.attrs.id=s}
 get textContent(){return this.nodeType===3?this._text:this.childNodes.map(n=>n.textContent).join('')}
 set textContent(s){for(const ch of this.childNodes)ch.parentElement=null;this.childNodes=[];if(this.nodeType===3)this._text=String(s);else this.appendChild(new DomNode(null,{},String(s)))}
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 get nextElementSibling(){if(!this.parentElement)return null;const el=this.parentElement.children;return el[el.indexOf(this)+1]||null;}
 getAttribute(k){return this.attrs[k]??null}
 setAttribute(k,v){this.attrs[k]=String(v)}
 appendChild(n){if(n.parentElement)n.parentElement.childNodes=n.parentElement.childNodes.filter(x=>x!==n);n.parentElement=this;this.childNodes.push(n);return n}
 insertBefore(n,b){if(n.parentElement)n.parentElement.childNodes=n.parentElement.childNodes.filter(x=>x!==n);n.parentElement=this;this.childNodes.splice(this.childNodes.indexOf(b),0,n);return n}
 contains(n){for(let p=n;p;p=p.parentElement)if(p===this)return true;return false}
 simple(sel){if(this.nodeType!==1)return false;const tag=sel.match(/^[a-zA-Z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;for(const m of sel.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(m[1]))return false;for(const m of sel.matchAll(/\[([\w-]+)\]/g))if(this.getAttribute(m[1])===null)return false;return true;}
 matches(sel){for(const alternative of sel.split(',')){let parts=alternative.trim().split(/\s+/),cur=this;if(!cur.simple(parts.pop()))continue;let ok=true;while(parts.length){const part=parts.pop();let p=cur.parentElement;while(p&&!p.simple(part))p=p.parentElement;if(!p){ok=false;break;}cur=p;}if(ok)return true;}return false}
 closest(sel){for(let p=this;p;p=p.parentElement)if(p.matches(sel))return p;return null}
 querySelectorAll(sel){const out=[];function visit(n){for(const child of n.children){if(child.matches(sel))out.push(child);visit(child)}}visit(this);return out}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
}
function convert(data){if(typeof data==='string')return new DomNode(null,{},data);let n=new DomNode(data.tag,data.attrs);for(const d of data.children||[])n.appendChild(convert(d));return n}
function el(tag,attrs={},...children){const n=new DomNode(tag,attrs);for(const c of children)n.appendChild(typeof c==='string'?new DomNode(null,{},c):c);return n}
function docFrom(root){return {documentElement:root, querySelectorAll:s=>root.querySelectorAll(s),querySelector:s=>root.querySelector(s),createElement:t=>el(t),getElementById:id=>{const walk=n=>n.id===id?n:n.children.map(walk).find(Boolean);return walk(root)||null}}}
const raw=JSON.parse(fs.readFileSync('tests/fixtures/warforum-view-fixture.json','utf8'));
const doc=docFrom(convert(raw.tree));
let count=0;function test(name,fn){fn();count++;console.log('PASS',name)}
test('real archived Warforum structure identifies all 44 posts, not tables/quoted bodies',()=>{
 const p=V.collectPosts(doc);
 assert.equal(p.length,44);assert.ok(p.every(x=>x.classic&&x.rows.length===3&&x.body.tagName==='TD'));assert.equal(new Set(p.map(x=>x.body)).size,44);
 assert.equal(new Set(p.flatMap(x=>x.rows)).size,132);assert.ok(p.every(x=>x.signature?.tagName==='TD'));
});
test('account identity read only from explicit logout element',()=>assert.equal(V.myNick(doc),raw.myNick));
test('hide ranks only marks 44 rank images',()=>{
 V.applyHides(doc,{hideRanks:true});
 assert.equal(doc.querySelectorAll('.dbb-view-rank').length,44);
 assert.ok(doc.querySelectorAll('.dbb-view-rank').every(x=>x.tagName==='IMG'&&x.getAttribute('src').startsWith('frcky/')));
 assert.equal(doc.querySelectorAll('.dbb-view-avatar').length,0);
 assert.equal(V.collectPosts(doc).length,44);
});
test('independent avatar hiding marks 18 avatar links and not rank images',()=>{
 V.applyHides(doc,{hideAvatars:true});
 assert.equal(doc.querySelectorAll('.dbb-view-avatar').length,18);
 assert.ok(doc.querySelectorAll('.dbb-view-avatar').every(x=>x.tagName==='A'));
 const css=doc.getElementById('drobbek-view-style').textContent;
 assert.ok(css.includes('.dbb-view-avatar{display:none!important}'));
 assert.ok(!css.includes('.dbb-view-rank{display:none!important}'));
});
test('hide signatures only hides 18 signature fragments, leaves edit history',()=>{
 const p=V.collectPosts(doc); const notes=p.map(x=>x.signature.querySelector('span.postdetails'));
 V.applyHides(doc,{hideSign:true});
 assert.equal(doc.querySelectorAll('.dbb-view-signature').length,18);
 for(let i=0;i<p.length;i++){
  assert.equal(notes[i].parentElement,p[i].signature);
  assert.ok(!notes[i].classList.contains('dbb-view-signature'));
 }
});
test('details hides registration and other details, leaves nick/rank/avatar outside',()=>{
 V.applyHides(doc,{hideDetails:true});
 const markers=doc.querySelectorAll('.dbb-view-details');
 assert.equal(markers.length,44);
 for(const details of markers){
  assert.ok(details.textContent.includes('Založen'));
  assert.equal(details.querySelectorAll('.dbb-view-rank, .dbb-view-avatar').length,0);
 }
 assert.equal(V.collectPosts(doc).length,44);
});
test('toggle all on/off is reversible and does not add duplicate wrappers',()=>{
 V.applyHides(doc,{hideRanks:true,hideAvatars:true,hideDetails:true,hideSign:true});
 V.applyHides(doc,{hideRanks:true,hideAvatars:true,hideDetails:true,hideSign:true});
 assert.equal(doc.querySelectorAll('.dbb-view-wrapper').length,62);
 V.applyHides(doc,{});
 const css=doc.getElementById('drobbek-view-style').textContent;
 for(const n of ['rank','avatar','details','signature']) assert.ok(!css.includes('.dbb-view-'+n+'{display:none!important}'));
});
test('code-link filter on real fixture matches 27 of 44 posts; hides 3 rows each',()=>{
 const r=V.filterPosts(doc,'links');assert.deepEqual(r,{ok:true,filter:'links',visible:27,total:44});assert.equal(doc.querySelectorAll('.dbb-view-filtered').length,51);
 const no=V.filterPosts(doc,'nolinks');assert.equal(no.visible,17);assert.equal(doc.querySelectorAll('.dbb-view-filtered').length,81);
});
test('all restores all post groups, reopens correct filter state',()=>{
 assert.equal(V.currentFilter(doc).filter,'nolinks');
 assert.equal(V.filterPosts(doc,'all').visible,44);
 assert.equal(doc.querySelectorAll('.dbb-view-filtered').length,0);
});
test('no explicit moderator role in actual archived sample, no guessing from post content',()=>{
 assert.equal(V.filterPosts(doc,'mods').visible,0);
 V.filterPosts(doc,'all');
});
test('own filter matches only authenticated author',()=>{
 const count=V.collectPosts(doc).filter(p=>p.author===raw.myNick).length;
 assert.equal(V.filterPosts(doc,'my').visible,count);
 V.filterPosts(doc,'all');
});
function makePost(name,rank,bodyChildren,sigText=''){
 const details=el('span',{class:'postdetails'},rank,el('br'),el('img',{src:'frcky/rank.gif'}),el('br'),el('a',{href:'https://example.test/avatar'},el('img',{src:'avatar.png'})),el('br'),'Založen: test',el('br'),'Příspěvky: 2');
 const profile=el('td',{class:'row1',rowspan:'2'},el('span',{class:'name'},name),details);
 const body=el('td',{class:'postbody'},...bodyChildren);
 const sig=el('td',{class:'genmed'},sigText,el('span',{class:'postdetails'},'edit note'));
 const main=el('td',{class:'row1'},el('table',{},el('tbody',{},el('tr',{},body),el('tr',{},sig))));
 return [el('tr',{},profile,main),el('tr',{},el('td',{class:'row1'},'footer')),el('tr',{},el('td',{class:'spacerow'},' '))];
}
const root=el('html',{},el('body',{},el('div',{class:'topnav'},el('a',{href:'login.php?logout=true'},'Odhlášení [ Al ]')),
 el('table',{class:'forumline'},el('tbody',{},
 ...makePost('Al','W.A.R. Moderátor',[el('span',{class:'code'},'http://example.test/x')]),
 ...makePost('Bob','Člen',['Al, ahoj.']),
 ...makePost('Carol','Člen',['Alfa text a https://example.test/Al',el('a',{href:'https://example.test/image'},el('img',{src:'thumb.png'}))],'________ https://example.test/signature'),
 ...makePost('AdminUser','Administrátor',['moderátorský post']),
 el('tr',{},el('td',{class:'cat'},'footer table'))
 ))));
const d2=docFrom(root);
test('synthetic: filters own and mention with word boundaries, not URL path or partial nick',()=>{
 assert.equal(V.filterPosts(d2,'my').visible,1);
 assert.equal(V.filterPosts(d2,'myreact').visible,2);
});
test('synthetic: correct CODE URL, not thumbnails or signature',()=>assert.equal(V.filterPosts(d2,'links').visible,1));
test('synthetic: role not text, explicit admin/mod rank',()=>assert.equal(V.filterPosts(d2,'mods').visible,2));
test('synthetic: no authenticated identity leaves previous filter untouched',()=>{
 d2.querySelector('.topnav a').setAttribute('href','login.php');
 const previous=V.currentFilter(d2);
 const r=V.filterPosts(d2,'my');
 assert.equal(r.ok,false);assert.equal(r.filter,'mods');assert.deepEqual(V.currentFilter(d2),previous);
});
test('synthetic: unsupported pages fail without hiding arbitrary containers',()=>{
 const unknown=docFrom(el('html',{},el('table',{class:'forumline'},el('tr',{},el('td',{},'unrelated')))));
 assert.equal(V.filterPosts(unknown,'links').ok,false);
 assert.equal(unknown.querySelectorAll('.dbb-view-filtered').length,0);
});
test('author counts cover every archived post and remain stable across filtering',()=>{
 const authors = V.currentFilter(doc).authors;
 assert.ok(authors.length);
 assert.equal(authors.reduce((n,a)=>n+a.count,0),44);
 const {name,count} = authors[0];
 assert.equal(V.filterPosts(doc,'all',{name,mode:'only'}).visible,count);
 assert.equal(doc.querySelectorAll('.dbb-view-filtered').length,3*(44-count));
 assert.deepEqual(V.currentFilter(doc).authors,authors);
 assert.equal(V.filterPosts(doc,'all',{name,mode:'hide'}).visible,44-count);
 assert.equal(doc.querySelectorAll('.dbb-view-filtered').length,3*count);
 V.filterPosts(doc,'all');
});
test('author is distinct from a mention, signature, prefix and site rank',()=>{
 assert.equal(V.filterPosts(d2,'all',{name:'al',mode:'only'}).visible,1);
 assert.deepEqual(V.currentFilter(d2).author,{name:'Al',mode:'only'});
 assert.equal(V.filterPosts(d2,'mods',{name:'Al',mode:'hide'}).visible,1);
 assert.equal(V.collectPosts(d2).find(p=>!p.row.classList.contains('dbb-view-filtered')).author,'AdminUser');
});
test('context menu preserves author and All clears both criteria',()=>{
 assert.equal(V.filterPosts(d2,'links').visible,0);
 assert.equal(V.filterPosts(d2,'nolinks').visible,3);
 assert.equal(V.filterPosts(d2,'all').visible,4);
 assert.equal(V.currentFilter(d2).author,null);
});
test('invalid author/mode and failed personal filter retain both previous criteria',()=>{
 V.filterPosts(d2,'nolinks',{name:'Bob',mode:'only'});
 const before=V.currentFilter(d2);
 for(const choice of [{name:'Else',mode:'only'},{name:'Carol',mode:'invalid'},{}]){
   assert.equal(V.filterPosts(d2,'links',choice).ok,false);
   assert.deepEqual(V.currentFilter(d2),before);
 }
 assert.equal(V.filterPosts(d2,'my',null).ok,false);
 assert.deepEqual(V.currentFilter(d2),before);
 V.filterPosts(d2,'all');
});
test('case and NFC variants merge but accent differences remain significant',()=>{
 const rows=['Žan','ŽAN','Žan'.normalize('NFD'),'Zan'].flatMap(n=>makePost(n,'Člen',['x']));
 const d=docFrom(el('html',{},el('table',{class:'forumline'},el('tbody',{},...rows))));
 assert.deepEqual(V.currentFilter(d).authors,[{name:'Zan',count:1},{name:'Žan',count:3}]);
 assert.equal(V.filterPosts(d,'all',{name:'žan',mode:'only'}).visible,3);
 assert.equal(V.currentFilter(d2).author,null);
});
test('modern post filtering hides only the matching root, without changing its content',()=>{
 const post=name=>el('article',{class:'post'},el('a',{class:'username'},name),el('div',{class:'postbody'},'Bob'));
 const d=docFrom(el('html',{},post('Al'),post('Bob')));
 assert.equal(V.filterPosts(d,'all',{name:'Bob',mode:'hide'}).visible,1);
 assert.equal(d.querySelectorAll('.dbb-view-filtered').length,1);
 assert.equal(d.querySelector('.dbb-view-filtered .username').textContent,'Bob');
});
const vm=require('node:vm');
Object.defineProperties(DomNode.prototype,{
 parentNode:{get(){return this.parentElement}},
 isConnected:{get(){return !!this.parentElement}},
 firstChild:{get(){return this.childNodes[0]}},
 lastChild:{get(){return this.childNodes.at(-1)}}
});
DomNode.prototype.addEventListener=function(k,cb){this['on'+k]=cb};
DomNode.prototype.remove=function(){const p=this.parentElement;p.childNodes=p.childNodes.filter(n=>n!==this);this.parentElement=null};
DomNode.prototype.replaceChildren=function(){for(const child of [...this.childNodes])child.remove()};
const page=vm.createContext({document:d2,DrobbekView:V,location:{href:'https://example.test/viewtopic.php?t=1'}});
vm.runInContext(fs.readFileSync('src/content/content.js','utf8').replace(/init\(\);\s*$/,''),page);
const notice=()=>d2.querySelector('.dbb-author-notice');
test('notice before the table remains usable at zero results, author reset preserves CODE',()=>{
 const r=page.applyFilter('links',{name:'Bob',mode:'only'});
 assert.equal(r.visible,0);
 assert.equal(notice().nextElementSibling,d2.querySelector('table.forumline'));
 assert.ok(notice().textContent.includes('Bob'));
 notice().children[1].onclick();
 assert.equal(notice(),null);
 assert.equal(V.currentFilter(d2).visible,1);
 assert.equal(V.currentFilter(d2).filter,'links');
});
test('notice updates in place, reset both filters and restore all rows',()=>{
 page.applyFilter('all',{name:'Bob',mode:'hide'});
 assert.equal(notice().lastChild.hidden,true);
 page.applyFilter('mods');
 assert.equal(notice().lastChild.hidden,false);
 assert.equal(d2.querySelectorAll('.dbb-author-notice').length,1);
 notice().lastChild.onclick();
 assert.equal(notice(),null);
 assert.equal(V.currentFilter(d2).visible,4);
});
async function openPopup(active=true){
 const html=fs.readFileSync('src/popup/popup.html','utf8');
 const controls=Object.fromEntries([...html.matchAll(/<(\w+)[^>]* id="(\w+)"/g)].map(([,tag,id])=>[id,el(tag,{id})]));
 const document={getElementById:id=>controls[id],createElement:t=>el(t)};
 const browser={runtime:{getManifest:()=>JSON.parse(fs.readFileSync("src/manifest.json","utf8")),sendMessage:async()=>({view:{}})},tabs:{
   query:async()=>[{id:1}],sendMessage:async(id,msg)=>{
     if(!active)return null;
     if(msg.type==='getFilter')return V.currentFilter(d2);
     if(msg.type==='setFilter')return page.applyFilter(msg.filter,msg.author);
     throw Error(msg.type);
   }
 }};
 const context=vm.createContext({document,browser,...controls});
 vm.runInContext(fs.readFileSync("src/version.js","utf8"),context);
 await vm.runInContext(fs.readFileSync("src/popup/popup.js","utf8"),context);
 return controls;
}
(async()=>{
 let ui=await openPopup();
 test('popup lists all authors with counts and a default empty selection',()=>{
   assert.equal(ui.authorRow.hidden,false);
   assert.equal(ui.authorMode.disabled,true);
   assert.equal(ui.authorSelect.children.length,5);
   assert.ok(ui.authorSelect.textContent.includes('Bob (1)'));
 });
 ui.authorSelect.value='Bob';await ui.authorSelect.onchange();
 ui.authorMode.value='hide';await ui.authorMode.onchange();
 ui=await openPopup();
 test('reopened popup restores author mode, nick and result count',()=>{
   assert.equal(ui.authorSelect.value,'Bob');assert.equal(ui.authorMode.value,'hide');
   assert.equal(ui.filterStatus.textContent,'Zobrazeno 3 z 4');
 });
 ui.filter.value='my';await ui.filter.onchange();
 test('popup restores previous filter if no signed-in user is detectable',()=>{
   assert.equal(ui.filter.value,'all');assert.equal(ui.authorSelect.value,'Bob');
   assert.match(ui.filterStatus.textContent,/uživatele/);assert.equal(ui.filter.disabled,false);
 });
 ui.filter.value='links';await ui.filter.onchange();
 ui.filter.value='all';await ui.filter.onchange();
 test('changing category back to all in popup keeps author choice',()=>assert.equal(V.currentFilter(d2).visible,3));
 await ui.clearFilters.onclick();
 test('popup reset removes notice and shows all posts',()=>{
   assert.equal(notice(),null);assert.equal(ui.clearFilters.hidden,true);
   assert.equal(ui.authorSelect.value,'');assert.equal(V.currentFilter(d2).visible,4);
 });
 ui=await openPopup(false);
 test('popup hides author controls on unsupported pages',()=>{
   assert.equal(ui.authorRow.hidden,true);assert.equal(ui.filter.disabled,true);
 });
 console.log(count+' offline view integration tests passed (structural DOM adapter)');
})().catch(err=>{console.error(err);process.exitCode=1});
