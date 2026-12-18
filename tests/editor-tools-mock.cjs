/* SPDX-License-Identifier: MPL-2.0 */
const assert=require("node:assert/strict");
require("../src/content/editor-tools.js");
const E=global.DrobbekEditor,base="https://www.warforum.xyz/";
let n=0;
function test(name,fn){fn();n++;console.log("PASS",name);}
class Node{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.value="";this.children=[];this.parentNode=null;this.dataset={};this.events={};this.attrs={};this.style={};this.textContent="";this.disabled=false;this.readOnly=false;this.selectionStart=0;this.selectionEnd=0;this.scrollTop=13;this.scrollLeft=0;this.maxLength=-1}
 appendChild(n){this.children.push(n);n.parentNode=this;return n}
 append(...nodes){for(const node of nodes)this.appendChild(node)}
 insertBefore(n,b){this.children.splice(this.children.indexOf(b),0,n);n.parentNode=this}
 setAttribute(k,v){this.attrs[k]=String(v)}
 getAttribute(k){return this.attrs[k]??null}
 addEventListener(name,fn){(this.events[name]??=new Set()).add(fn)}
 removeEventListener(name,fn){this.events[name]?.delete(fn)}
 dispatchEvent(e){for(const fn of this.events[e.type]||[])fn(e);return true;}
 focus(){this.ownerDocument.activeElement=this}
 select(){this.setSelectionRange(0,this.value.length)}
 setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
 setRangeText(s,a,b){this.value=this.value.slice(0,a)+s+this.value.slice(b);this.setSelectionRange(a+s.length,a+s.length)}
 scrollIntoView(){}
 all(f){return this.children.flatMap(n=>[...(f(n)?[n]:[]),...(n.all?.(f)||[])])}
 click(){this.dispatchEvent({type:"click"})}
}
function fixture(body="",url=base+"posting.php?mode=editpost&p=12",auth=true){
 const doc={baseURI:url};let confirm=true,inputs=0;
 doc.defaultView={Event:class{constructor(type,opts){this.type=type;Object.assign(this,opts)}},confirm:()=>confirm};
 doc.createElement=t=>new Node(doc,t);doc.createTextNode=t=>({textContent:t});
 const form=new Node(doc,"form");form.method="post";form.setAttribute("action",auth?"posting.php":"https://evil.test/posting.php");
 const ta=new Node(doc,"textarea");ta.name="message";ta.form=form;ta.value=body;form.appendChild(ta);ta.focus();
 ta.addEventListener("input",()=>inputs++);
 E.setNavigator(ta,(s,e)=>{ta.focus();ta.setSelectionRange(s,e);ta.revealed=[s,e];return true;});
 return {doc,ta,form,url,get inputs(){return inputs},set confirm(v){confirm=v},install(settings={editorShortcuts:true,searchNreplace:true}){return E.install(ta,settings,url);}};
}
const button=(api,label)=>api.root.all(n=>n.tagName==="BUTTON"&&n.textContent===label)[0];
const input=(api,label)=>api.root.all(n=>n.attrs?.["aria-label"]===label)[0];
const status=api=>api.root.all(n=>n.attrs?.role==="status")[0].textContent;
const key=(k,extras={})=>({type:"keydown",key:k,ctrlKey:true,altKey:false,shiftKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},...extras});
test("line offsets include empty lines and trailing newline; no visual wrap approximation",()=>{
 assert.deepEqual(E.lineRange("abc\n\nčau\n",1),{start:0,end:3});assert.deepEqual(E.lineRange("abc\n\nčau\n",2),{start:4,end:4});assert.deepEqual(E.lineRange("abc\n\nčau\n",4),{start:9,end:9});assert.equal(E.lineRange("abc\n",3),null);assert.equal(E.lineRange("",0),null);
});
test("literal query, no regex interpretation, correct UTF-16 offsets",()=>{
 assert.deepEqual(E.matches("🙂[b] [B] a.b","[b]"),[{start:2,end:5},{start:6,end:9}]);
 assert.deepEqual(E.matches("a.b axb","a.b",true),[{start:0,end:3}]);assert.deepEqual(E.matches("áÁ","Á",false),[{start:0,end:1},{start:1,end:2}]);assert.equal(E.matches("a","").length,0);
});
test("next and previous wrap without skipping the first eligible match",()=>{
 const r=E.matches("a a a","a");assert.equal(E.findMatch(r,2,3).start,4);assert.equal(E.findMatch(r,4,5).start,0);assert.equal(E.findMatch(r,0,1,true).start,4);assert.equal(E.findMatch(r,2,3,true).start,0);
});
test("selected BBCode wraps, retains selection, repeated shortcut removes exact pair",()=>{
 const a=fixture("z ahoj x");a.ta.setSelectionRange(2,6);const api=a.install();api.applyTag("b");assert.equal(a.ta.value,"z [b]ahoj[/b] x");assert.deepEqual([a.ta.selectionStart,a.ta.selectionEnd],[5,9]);api.applyTag("b");assert.equal(a.ta.value,"z ahoj x");assert.equal(a.inputs,2);
});
test("empty selection produces a tag pair with cursor in-between",()=>{
 const a=fixture("abc");a.ta.setSelectionRange(1,1);a.install().applyTag("quote");assert.equal(a.ta.value,"a[quote][/quote]bc");assert.equal(a.ta.selectionStart,8);assert.equal(a.ta.selectionEnd,8);
});
test("nested formatting retained",()=>{
 const a=fixture("[b]text[/b]");a.ta.setSelectionRange(0,a.ta.value.length);a.install().applyTag("i");assert.equal(a.ta.value,"[i][b]text[/b][/i]");
});
test("edit command uses browser transaction when available, emits one input",()=>{
 const a=fixture("abc");a.ta.setSelectionRange(1,2);
 a.doc.execCommand=(name,ui,value)=>{assert.equal(name,"insertText");a.ta.setRangeText(value,a.ta.selectionStart,a.ta.selectionEnd);a.ta.dispatchEvent({type:"input"});return true;};
 a.install().applyTag("u");assert.equal(a.ta.value,"a[u]b[/u]c");assert.equal(a.inputs,1);
});
test("edit fallback if execCommand unsupported, respecting maximum length",()=>{
 const a=fixture("abc");a.doc.execCommand=()=>false;a.ta.maxLength=3;a.ta.setSelectionRange(0,3);a.install().applyTag("b");assert.equal(a.ta.value,"abc");assert.equal(a.inputs,0);a.ta.maxLength=100;a.ta.setSelectionRange(0,3);E.edit(a.ta,{start:0,end:3,insert:"d",selStart:1,selEnd:1});assert.equal(a.ta.value,"d");assert.equal(a.inputs,1);
});
test("shortcut processing excludes unrelated, composition, repeat, AltGraph, Meta",()=>{
 for(const extra of [{defaultPrevented:true},{isComposing:true},{repeat:true},{metaKey:true},{getModifierState:()=>true},{ctrlKey:false},{shiftKey:true}])assert.equal(E.shortcut(key("b",extra),true,true),"");
 assert.equal(E.shortcut(key("b"),true,true),"b");assert.equal(E.shortcut(key("g",{altKey:true}),true,true),"line");assert.equal(E.shortcut(key("f",{shiftKey:true}),false,true),"find");
});
test("keyboard binding attached only to actual editable posting field",()=>{
 const a=fixture("word"),api=a.install();a.ta.setSelectionRange(0,4);const e=key("b");a.ta.dispatchEvent(e);assert.equal(a.ta.value,"[b]word[/b]");assert.equal(e.defaultPrevented,true);assert.equal(e.stopped,true);assert.equal(a.install(),undefined);
 for(const wrong of [fixture("x",base+"viewforum.php?f=1"),fixture("x",base+"posting.php?mode=newtopic&f=2",false)])assert.equal(wrong.install(),undefined);
 a.ta.readOnly=true;const e2=key("i");a.ta.dispatchEvent(e2);assert.equal(e2.defaultPrevented,false);
});
test("independent feature settings",()=>{
 const a=fixture("abc"),api=a.install({editorShortcuts:false,searchNreplace:true});assert.ok(button(api,"Najít / nahradit"));assert.equal(button(api,"Přejít na řádek"),undefined);
 const e=key("b");a.ta.dispatchEvent(e);assert.equal(e.defaultPrevented,false);
 const b=fixture(),api2=b.install({editorShortcuts:true,searchNreplace:false});assert.ok(button(api2,"Přejít na řádek"));assert.equal(button(api2,"Najít / nahradit"),undefined);
 assert.equal(fixture().install({editorShortcuts:false,searchNreplace:false}),undefined);
});
test("find UI prefilled with selection and literal case option",()=>{
 const a=fixture("Alpha alpha ALPHA"),api=a.install();a.ta.setSelectionRange(0,5);api.showFind();
 const q=input(api,"Hledaný text"),casebox=input(api,"Rozlišovat velikost písmen");assert.equal(q.value,"Alpha");assert.match(status(api),/Nalezeno: 1/);
 casebox.checked=false;casebox.dispatchEvent({type:"input"});assert.match(status(api),/Nalezeno: 3/);
 api.find();assert.deepEqual(a.ta.revealed,[6,11]);api.find();assert.deepEqual(a.ta.revealed,[12,17]);api.find();assert.deepEqual(a.ta.revealed,[0,5]);
});
test("replace one only after matching selection; no accidental replace if text changed",()=>{
 const a=fixture("a a"),api=a.install();input(api,"Hledaný text").value="a";input(api,"Náhradní text").value="bbb";
 api.replaceOne();assert.equal(a.ta.value,"a a");api.replaceOne();assert.equal(a.ta.value,"bbb a");assert.equal(a.inputs,1);
 api.find();a.ta.value="other";api.replaceOne();assert.equal(a.ta.value,"other");assert.equal(a.inputs,1);
});
test("replace all confirmation and literal replacement including dollar signs",()=>{
 const a=fixture("a.a a.a"),api=a.install();input(api,"Hledaný text").value="a.a";input(api,"Náhradní text").value="$&";
 a.confirm=false;api.replaceAll();assert.equal(a.ta.value,"a.a a.a");a.confirm=true;api.replaceAll();assert.equal(a.ta.value,"$& $&");assert.equal(a.inputs,1);assert.match(status(api),/Nahrazeno: 2/);
});
test("output ceiling prevents huge replacements and preserves original",()=>{
 const body="a".repeat(3000);assert.equal(E.replaceAllPlan(body,E.matches(body,"a"),"z".repeat(1000)),null);
 const a=fixture("one one"),api=a.install();a.ta.maxLength=7;input(api,"Hledaný text").value="one";input(api,"Náhradní text").value="three";api.replaceAll();assert.equal(a.ta.value,"one one");
});
test("line jump works to exact logical index, invalid line does not alter selection",()=>{
 const a=fixture("a\n\nlast"),api=a.install();api.showLine();const l=input(api,"Číslo řádku");l.value="3";api.jump();assert.deepEqual(a.ta.revealed,[3,3]);l.value="9";api.jump();assert.deepEqual(a.ta.revealed,[3,3]);assert.match(status(api),/Neplatné číslo/);
});
test("empty replacement deletes match and still sends input",()=>{
 const a=fixture("foo foo"),api=a.install();input(api,"Hledaný text").value="foo";api.find();api.replaceOne();assert.equal(a.ta.value," foo");assert.equal(a.inputs,1);
});
test("search controls are type=button; Enter intercepted, Escape closes and returns focus",()=>{
 const a=fixture("one"),api=a.install();api.showFind();const q=input(api,"Hledaný text");q.value="one";
 const evt=key("Enter");q.dispatchEvent(evt);assert.equal(evt.defaultPrevented,true);assert.equal(a.ta.value,"one");
 assert.ok(api.root.all(n=>n.tagName==="BUTTON").every(b=>b.type==="button"));
 const esc=key("Escape");api.root.dispatchEvent(esc);assert.equal(esc.defaultPrevented,true);assert.equal(a.doc.activeElement,a.ta);
});
console.log(n+" editor tools logic and UI tests passed (mocked DOM)");
