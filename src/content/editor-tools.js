/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(g){
  "use strict";
  const TAGS = {b:"b",i:"i",u:"u",q:"quote",c:"code",h:"hide",l:"url"};
  const MAX_OUTPUT = 1000000;
  const navigators = new WeakMap();
  function isEditor(ta,href) {
    if(!ta || !/^(message|input)$/i.test(ta.name||"") || !ta.form || ta.disabled || ta.readOnly) return false;
    try {
      const current=new URL(href), action=new URL(ta.form.getAttribute("action")||href,ta.ownerDocument.baseURI);
      return current.origin===action.origin && /\/(posting|privmsg)\.php$/i.test(action.pathname)
        && /\/(viewtopic|posting|privmsg)\.php$/i.test(current.pathname) && String(ta.form.method).toLowerCase()==="post";
    } catch {return false;}
  }
  function lineRange(text,number) {
    if(!Number.isSafeInteger(number)||number<1)return null;
    let start=0;
    for(let i=1;i<number;i++){
      const n=text.indexOf("\n",start);if(n<0)return null;start=n+1;
    }
    const end=text.indexOf("\n",start);
    return {start,end:end<0?text.length:end};
  }
  function matches(text,query,sensitive=false) {
    if(!query || query.length>1024)return [];
    const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const re=new RegExp(escaped,sensitive?"gu":"giu");
    return Array.from(text.matchAll(re),m=>({start:m.index,end:m.index+m[0].length}));
  }
  function findMatch(ranges,from,to,back=false) {
    if(!ranges.length)return null;
    return back ? [...ranges].reverse().find(r=>r.end<=from)||ranges[ranges.length-1]
      : ranges.find(r=>r.start>=to)||ranges[0];
  }
  function wrapPlan(text,start,end,tag) {
    if(!Object.values(TAGS).includes(tag))return null;
    const open="["+tag+"]",close="[/"+tag+"]",selected=text.slice(start,end);
    // Repeated shortcut on the still-selected text removes only immediately
    // adjacent exact tag pairs, not arbitrary nested or attribute tags.
    if(start!==end && start>=open.length && text.slice(start-open.length,start).toLowerCase()===open &&
      text.slice(end,end+close.length).toLowerCase()===close){
      return {start:start-open.length,end:end+close.length,insert:selected,selStart:start-open.length,selEnd:end-open.length};
    }
    return {start,end,insert:open+selected+close,selStart:start+open.length,selEnd:end+open.length};
  }
  function replaceAllPlan(text,ranges,replacement) {
    if(!ranges.length)return null;
    const size=text.length+ranges.reduce((n,r)=>n+replacement.length-(r.end-r.start),0);
    if(size>Math.max(text.length,MAX_OUTPUT))return null;
    const pieces=[];let pos=0;
    for(const r of ranges){pieces.push(text.slice(pos,r.start),replacement);pos=r.end;}
    pieces.push(text.slice(pos));
    return pieces.join("");
  }
  function canEdit(ta,size) {
    return !ta.disabled && !ta.readOnly && size<=Math.max(ta.value.length,MAX_OUTPUT) &&
      (!(ta.maxLength>=0) || size<=Math.max(ta.value.length,ta.maxLength));
  }
  function edit(ta,plan) {
    const {start,end,insert,selStart,selEnd}=plan;
    const before=ta.value, expected=before.slice(0,start)+insert+before.slice(end);
    if(!canEdit(ta,expected.length))return false;
    const doc=ta.ownerDocument, w=doc.defaultView;
    const st=ta.scrollTop, sl=ta.scrollLeft;
    ta.focus({preventScroll:true});ta.setSelectionRange(start,end);
    let observed=false;
    const input=()=>{observed=true;};ta.addEventListener("input",input);
    // Prefer the browser's editing transaction where available, keeping native
    // undo. The standard range replacement fallback never edits another field.
    try {
      if(typeof doc.execCommand==="function" && doc.activeElement===ta && before!==expected) {
        doc.execCommand(insert?"insertText":"delete",false,insert);
      }
    } catch {}
    try {
      if(ta.value===before && before!==expected) ta.setRangeText(insert,start,end,"end");
    } finally {ta.removeEventListener("input",input);}
    if(ta.value!==expected)return false;
    ta.setSelectionRange(selStart,selEnd);
    ta.scrollTop=st;ta.scrollLeft=sl;
    if(before!==expected && !observed)ta.dispatchEvent(new w.Event("input",{bubbles:true}));
    return true;
  }
  function setNavigator(ta,fn){navigators.set(ta,fn);}
  function reveal(ta,start,end) {
    // When the syntax highlighter has a mirror, use its exact wrapped-line
    // coordinates. Otherwise measure the text in a temporary offscreen box.
    const fn=navigators.get(ta);
    if(fn && fn(start,end))return;
    const doc=ta.ownerDocument,w=doc.defaultView;
    let mirror;
    try{
      const css=w.getComputedStyle(ta);
      mirror=doc.createElement("div");
      Object.assign(mirror.style,{position:"fixed",left:"-100000px",top:"0",visibility:"hidden",
        pointerEvents:"none",boxSizing:"border-box",width:ta.clientWidth+"px",height:"auto",
        whiteSpace:ta.wrap==="off"?"pre":"pre-wrap",overflowWrap:ta.wrap==="off"?"normal":"break-word"});
      for(const prop of ["fontFamily","fontSize","fontWeight","fontStyle","fontVariant","lineHeight","letterSpacing","wordSpacing","textIndent","textAlign","direction","tabSize","padding","wordBreak","textTransform"])mirror.style[prop]=css[prop];
      mirror.appendChild(doc.createTextNode(ta.value.slice(0,start)));
      const mark=doc.createElement("span");mark.textContent=ta.value.slice(start,start+1)||"\u200b";mirror.appendChild(mark);
      mirror.appendChild(doc.createTextNode(ta.value.slice(start+1)));
      doc.documentElement.appendChild(mirror);
      ta.focus({preventScroll:true});ta.setSelectionRange(start,end);
      const y=mark.getBoundingClientRect().top-mirror.getBoundingClientRect().top;
      ta.scrollTop=Math.max(0,y-ta.clientHeight/2);
      if(ta.wrap==="off")ta.scrollLeft=Math.max(0,mark.getBoundingClientRect().left-mirror.getBoundingClientRect().left-ta.clientWidth/2);
    } catch {ta.focus({preventScroll:true});ta.setSelectionRange(start,end);}
    finally{mirror?.remove();}
    ta.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function shortcut(e,format,search) {
    if(e.defaultPrevented||e.isComposing||e.repeat||e.metaKey||!e.ctrlKey || e.getModifierState?.("AltGraph"))return "";
    const key=e.key.toLowerCase();
    if(search && e.shiftKey && !e.altKey && key==="f")return "find";
    if(!format||e.shiftKey)return "";
    if(!e.altKey && ["b","i","u"].includes(key))return key;
    if(e.altKey && ["q","c","h","l","g"].includes(key))return key==="g"?"line":key;
    return "";
  }
  function install(ta,settings,href=g.location.href){
    const format=settings.editorShortcuts!==false, search=!!settings.searchNreplace;
    if((!format&&!search)||!isEditor(ta,href)||ta.dataset.drobbekEditorTools)return;
    const doc=ta.ownerDocument,w=doc.defaultView;
    ta.dataset.drobbekEditorTools="1";
    const root=doc.createElement("div");root.className="dbb-editor-tools";
    const bar=doc.createElement("div");bar.className="dbb-editor-tools-bar";
    const mk=(tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n;};
    const button=(label,action,title)=>{const b=mk("button",label);b.type="button";if(title)b.title=title;b.addEventListener("click",action);return b;};
    const input=(label,type="text")=>{const el=mk("input");el.type=type;el.setAttribute("aria-label",label);return el;};
    const status=mk("span");status.setAttribute("role","status");status.className="dbb-editor-tools-status";
    const say=msg=>{status.textContent=msg;};
    const findPanel=mk("div");findPanel.className="dbb-editor-tool-panel";findPanel.hidden=true;
    const linePanel=mk("div");linePanel.className="dbb-editor-tool-panel";linePanel.hidden=true;
    const field=input("Hledaný text");field.placeholder="Najít";field.maxLength=1024;
    const repl=input("Náhradní text");repl.placeholder="Nahradit čím";repl.maxLength=4096;
    const caseBox=input("Rozlišovat velikost písmen","checkbox");caseBox.checked=true;
    const caseLabel=mk("label");caseLabel.append(caseBox,doc.createTextNode("Rozlišovat velikost"));
    const number=input("Číslo řádku","number");number.min="1";number.step="1";number.placeholder="Řádek";
    let last=null;
    const currentMatches=()=>matches(ta.value,field.value,caseBox.checked);
    const clearLast=()=>{last=null;};
    function count(){if(!field.value){say("Zadej hledaný text.");return;}const n=currentMatches().length;say(n?"Nalezeno: "+n:"Nenalezeno.");}
    function find(back=false){
      const ranges=currentMatches();
      if(!ranges.length){last=null;say(field.value?"Nenalezeno.":"Zadej hledaný text.");return;}
      const r=findMatch(ranges,ta.selectionStart,ta.selectionEnd,back);
      last={...r,body:ta.value,query:field.value,sensitive:caseBox.checked};
      reveal(ta,r.start,r.end);say("Výskyt "+(ranges.indexOf(r)+1)+" z "+ranges.length);
      return r;
    }
    function replaceOne(){
      const r=last;
      if(!r||r.body!==ta.value||r.query!==field.value||r.sensitive!==caseBox.checked||
        r.start!==ta.selectionStart||r.end!==ta.selectionEnd){find();return;}
      last=null;
      const end=r.start+repl.value.length;
      if(!edit(ta,{start:r.start,end:r.end,insert:repl.value,selStart:end,selEnd:end})){say("Nahrazení se nepodařilo nebo je text příliš dlouhý.");return;}
      say("Nahrazen jeden výskyt. Další vyhledej tlačítkem Další.");
    }
    function replaceAll(){
      const before=ta.value,ranges=currentMatches();
      if(!ranges.length){count();return;}
      const after=replaceAllPlan(before,ranges,repl.value);
      if(after===null||!canEdit(ta,after.length)){say("Výsledný text je příliš dlouhý.");return;}
      if(after===before){say("Text je beze změny.");return;}
      if(!w.confirm("Drobbek: Nahradit všech "+ranges.length+" výskytů v tomto příspěvku?"))return;
      if(ta.value!==before){say("Text se změnil. Zkus náhradu znovu.");return;}
      const caret=Math.min(ta.selectionStart,after.length);last=null;
      if(edit(ta,{start:0,end:before.length,insert:after,selStart:caret,selEnd:caret}))say("Nahrazeno: "+ranges.length);
      else say("Nahrazení se nepodařilo.");
    }
    function close(){
      findPanel.hidden=linePanel.hidden=true;last=null;say("");ta.focus({preventScroll:true});
    }
    function showFind(){
      const selected=ta.value.slice(ta.selectionStart,ta.selectionEnd);
      if(selected && selected.length<=1024 && !/[\r\n]/.test(selected))field.value=selected;
      linePanel.hidden=true;findPanel.hidden=false;last=null;count();field.focus();field.select();
    }
    function jump(){
      const val=Number(number.value),range=lineRange(ta.value,val);
      if(!range){say("Neplatné číslo řádku. Rozsah: 1–"+ta.value.split("\n").length+".");return;}
      reveal(ta,range.start,range.start);say("Řádek "+val);
    }
    function showLine(){
      findPanel.hidden=true;linePanel.hidden=false;last=null;
      number.value=String(ta.value.slice(0,ta.selectionStart).split("\n").length);
      say("Celkem řádků: "+ta.value.split("\n").length);number.focus();number.select();
    }
    function applyTag(tag){
      const plan=wrapPlan(ta.value,ta.selectionStart,ta.selectionEnd,tag);
      if(plan && !edit(ta,plan))say("Změnu BBCode nelze provést.");
    }
    if(search){
      bar.appendChild(button("Najít / nahradit",showFind,"Ctrl+Shift+F"));
      findPanel.append(field,repl,caseLabel,button("Předchozí",()=>find(true)),button("Další",()=>find()),button("Nahradit",replaceOne),button("Nahradit vše",replaceAll),button("Zavřít",close));
      for(const e of [field,caseBox])e.addEventListener("input",()=>{clearLast();count();});
      field.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();find(e.shiftKey);}});
      repl.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();replaceOne();}});
    }
    if(format){
      bar.appendChild(button("Přejít na řádek",showLine,"Ctrl+Alt+G"));
      const help=mk("span","Ctrl+B/I/U · Ctrl+Alt+Q/C/H/L/G");help.className="dbb-editor-tools-hint";
      help.title="Tučné / kurzíva / podtržení · citace / kód / skrytý text / odkaz / řádek";
      bar.appendChild(help);
      linePanel.append(number,button("Přejít",jump),button("Zavřít",close));
      number.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();jump();}});
    }
    root.append(bar,findPanel,linePanel,status);
    ta.parentNode.insertBefore(root,ta);
    root.addEventListener("keydown",e=>{if(e.key==="Escape"&&(!findPanel.hidden||!linePanel.hidden)){e.preventDefault();e.stopPropagation();close();}});
    ta.addEventListener("keydown",e=>{
      const action=shortcut(e,format,search);
      if(!action||ta.readOnly||ta.disabled)return;
      e.preventDefault();e.stopPropagation();
      if(action==="find")showFind();
      else if(action==="line")showLine();
      else applyTag(TAGS[action]);
    },true);
    return {root,find,replaceOne,replaceAll,showFind,showLine,jump,applyTag,close};
  }
  g.DrobbekEditor={isEditor,lineRange,matches,findMatch,wrapPlan,replaceAllPlan,edit,reveal,shortcut,install,setNavigator};
})(globalThis);
