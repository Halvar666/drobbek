/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(global){
  "use strict";
  const MAX_ITEM=32000, CODE_START="\uFDD0", CODE_END="\uFDD1";
  const SKIP="script,style,noscript,template,button,input,select,textarea,form,iframe,object,embed,img,svg,video,audio,.dbb-quote-tools,.dbb-imgcode-controls,.dbb-rq,.signature,.postprofile,.post-buttons,.post-buttons-container,.postdetails,.post-notice,.hiddencontent,.hidetext,[hidden],[aria-hidden='true']";
  const BLOCKS=new Set(["DIV","P","LI","UL","OL","TABLE","TR","BLOCKQUOTE","PRE","DL","DT","DD","SECTION","ARTICLE","H1","H2","H3","H4","H5","H6","HR"]);
  const escapeTags=s=>s.replace(/\[\/?(?:[a-z][a-z0-9_-]*|\*)(?:\s*=[^\]\r\n]*)?\s*\]/gi,tag=>"［"+tag.slice(1,-1)+"］");
  const cleanAuthor=s=>String(s||"").replace(/[\r\n\u0000-\u001f]/g," ").replace(/"/g,"”").replace(/\[/g,"［").replace(/\]/g,"］").trim().slice(0,128);
  function postContainer(post){
    return post.classic ? post.body : post.body.querySelector(".content") || post.body;
  }
  function postId(post){
    const values=new Set();
    if(post.classic){
      for(const a of post.nick?.querySelectorAll("a[name], a[id]")||[]){
        for(const v of [a.getAttribute("name"),a.getAttribute("id")])if(/^\d{1,20}$/.test(v||""))values.add(v);
      }
    }else{
      const data=post.row.getAttribute("data-post-id"), match=String(post.row.id||"").match(/^(?:p|post)[_-]?(\d{1,20})$/i);
      if(/^\d{1,20}$/.test(data||""))values.add(data);
      if(match)values.add(match[1]);
    }
    return values.size===1?[...values][0]:"";
  }
  function hidden(el,win){
    if(el.matches(SKIP))return true;
    const style=win.getComputedStyle(el);
    return style.display==="none" || style.visibility==="hidden" || style.visibility==="collapse" || style.contentVisibility==="hidden" || style.opacity==="0";
  }
  function rangeWithin(range,body){
    return Boolean(range && !range.collapsed && body.contains(range.startContainer) && body.contains(range.endContainer));
  }
  function endpointVisible(node,body,win){
    let el=node.nodeType===1?node:node.parentElement;
    for(;el;el=el.parentElement){
      if(hidden(el,win))return false;
      if(el===body)return true;
    }
    return false;
  }
  function extract(body,range=null){
    if(!body?.isConnected || !body.getClientRects().length)return "";
    const win=body.ownerDocument.defaultView;
    if(hidden(body,win) || range && (!rangeWithin(range,body) ||
      !endpointVisible(range.startContainer,body,win) || !endpointVisible(range.endContainer,body,win)))return "";
    // Read the live DOM only. Never copy href/src attributes, hidden DOM text,
    // signatures or buttons. Clip text nodes to the actual selection boundaries.
    let output="", count=0, overflow=false;
    const append=s=>{
      if(!s||overflow)return;
      count+=s.length;if(count>MAX_ITEM*2){overflow=true;return;}
      output+=s;
    };
    const br=()=>{if(output && !output.endsWith("\n"))append("\n");};
    function codeText(raw){return raw.replace(/\[\/code\s*\]/gi,m=>"［"+m.slice(1,-1)+"］");}
    function walk(node,code=false,pre=false,depth=0){
      if(overflow || depth>100 || range && !range.intersectsNode(node))return;
      if(node.nodeType===3){
        let s=node.nodeValue||"";
        const a=range?.startContainer===node?range.startOffset:0;
        const b=range?.endContainer===node?range.endOffset:s.length;
        s=s.slice(a,b).replace(/[\uFDD0\uFDD1]/g,"�");
        if(!pre&&!code){
          s=s.replace(/[\t\r\n\f ]+/g," ");
          if(output.endsWith(" ")&&s.startsWith(" "))s=s.slice(1);
        }
        append(code?codeText(s):escapeTags(s));return;
      }
      if(node.nodeType!==1 || hidden(node,win))return;
      if(node.tagName==="BR"){append("\n");return;}
      const original=global.DrobbekInternalLinks?.originalLabel(node);
      if(original!=null && (!range || (range.comparePoint?.(node.firstChild,0)===0 &&
          range.comparePoint?.(node.firstChild,node.firstChild.length)===0))){
        append(code?codeText(original):escapeTags(original));return;
      }
      const detail=node.tagName==="DETAILS"&&!node.open;
      const style=win.getComputedStyle(node);
      const isCode=!code && (node.tagName==="PRE"||node.tagName==="CODE"||node.classList.contains("code"));
      const block=node!==body&&(BLOCKS.has(node.tagName)||isCode);
      if(block)br();
      if(isCode){
        const position=output.length;
        append(CODE_START+"\n");
        for(const ch of node.childNodes)walk(ch,true,true,depth+1);
        if(!output.slice(position+1).trim())output=output.slice(0,position);
        else{br();append(CODE_END+"\n");}
      }else{
        for(const ch of node.childNodes){
          if(detail&&!(ch.nodeType===1&&ch.tagName==="SUMMARY"))continue;
          walk(ch,code,pre||/^(pre|break-spaces)/.test(style.whiteSpace),depth+1);
        }
      }
      if(block)br();
    }
    walk(body);
    if(overflow)return null;
    // Keep literal whitespace in CODE blocks; normalize only outer plain text.
    let result=output.split(/(\uFDD0[\s\S]*?\uFDD1)/g).map((part,i)=>i%2?"[code]"+codeText(part.slice(1,-1))+"[/code]":escapeTags(part).replace(/[ \t]+\n/g,"\n").replace(/\n[ \t]+/g,"\n").replace(/\n{3,}/g,"\n\n")).join("").trim();
    if(result.length>MAX_ITEM)return null;
    return result;
  }
  const format=item=>{
    const author=cleanAuthor(item.author);
    return (author?'[quote="'+author+'"]':'[quote]')+"\n"+item.text+"\n[/quote]\n";
  };
  function insert(ta,items){
    if(!ta?.isConnected || ta.disabled || ta.readOnly)return false;
    const blocks=items.map(format).join("\n");
    if(!blocks)return false;
    // Do not replace any previously selected text in the editor.
    const pos=ta.selectionEnd??ta.value.length;
    const before=ta.value.slice(0,pos),after=ta.value.slice(pos);
    const text=(before&&!before.endsWith("\n")?"\n":"")+blocks+(after&&!after.startsWith("\n")?"\n":"");
    if(ta.maxLength>=0 && ta.value.length+text.length>ta.maxLength)return false;
    ta.value=before+text+after;
    ta.focus();ta.setSelectionRange(pos+text.length,pos+text.length);
    ta.dispatchEvent(new ta.ownerDocument.defaultView.Event("input",{bubbles:true}));
    ta.scrollIntoView({block:"center"});
    return true;
  }
  function install(settings){
    const quick=settings.quickQuote===true,partial=settings.selectedQuote!==false,multi=settings.multiQuote!==false;
    if(!quick&&!partial&&!multi)return;
    const doc=global.document,win=doc.defaultView,url=new URL(global.location.href);
    const viewing=/\/viewtopic\.php$/i.test(url.pathname);
    if(!viewing&&!/\/posting\.php$/i.test(url.pathname))return;
    // Validate the actual quick-reply form using the drafts' verified target
    // and authenticated account. Never pick an unrelated textarea.
    let ta,context;
    for(const candidate of doc.querySelectorAll('textarea[name="message"],textarea[name="input"]')){
      const c=global.DrobbekDrafts.identify(candidate,url.href);
      if(c?.kind==="reply"){ta=candidate;context=c;break;}
    }
    if(!ta||ta.dataset.drobbekQuotesReady)return;
    ta.dataset.drobbekQuotesReady="1";
    const scope=[context.origin,context.user,context.target];
    const posts=viewing?global.DrobbekView.collectPosts(doc).map(p=>({...p,content:postContainer(p),postId:postId(p)})):[];
    let items=[],busy=false,selected=null,frame=0,selectionButtonFocus=false;
    const controls=[];
    const button=(text,handler,title="")=>{
      const b=doc.createElement("button");b.type="button";b.textContent=text;if(title)b.title=title;
      b.addEventListener("mousedown",e=>e.preventDefault());
      b.addEventListener("click",handler);return b;
    };
    const status=doc.createElement("span");status.className="dbb-quote-status";status.setAttribute("role","status");
    const panel=doc.createElement("div");panel.className="dbb-quote-panel";panel.hidden=true;
    const title=doc.createElement("strong"),list=doc.createElement("ol");
    const actions=doc.createElement("div");actions.className="dbb-quote-actions";
    const jump=button("Citace (0) – k odpovědi",()=>{panel.scrollIntoView({block:"center"});});
    jump.className="dbb-quote-jump";jump.hidden=true;
    const flash=doc.createElement("div");flash.className="dbb-quote-flash";flash.setAttribute("role","status");flash.hidden=true;
    let flashTimer;
    function announce(text,error=false){
      status.textContent=text;status.classList.toggle("dbb-quote-error",error);
      panel.hidden=false;
      if(viewing){
        flash.textContent=text;flash.hidden=false;flash.classList.toggle("dbb-quote-error",error);
        win.clearTimeout(flashTimer);flashTimer=win.setTimeout(()=>flash.hidden=true,2800);
      }
    }
    async function queue(operation,extra={}){
      if(busy)return false;
      busy=true;render();
      try{
        const result=await browser.runtime.sendMessage({type:"quoteQueue",scope,operation,...extra});
        if(!result?.ok){announce(result?.error||"Fronta citací není dostupná.",true);return false;}
        items=result.items||[];
        if(operation==="add")announce(result.duplicate?"Tato citace již je ve frontě.":"Citace přidána do fronty ("+items.length+").");
        return true;
      }catch{announce("Frontu citací se nepodařilo načíst nebo změnit.",true);return false;}
      finally{busy=false;render();}
    }
    const addAll=button("Vložit citace",async()=>{
      if(busy||!items.length)return;
      const snapshot=items.slice();
      if(!insert(ta,snapshot)){announce("Citace se nevejdou do editoru nebo editor není dostupný.",true);return;}
      if(await queue("consume",{ids:snapshot.map(x=>x.id)}))announce("Citace vloženy do odpovědi.");
      else announce("Citace byly vloženy, ale frontu se nepodařilo vyprázdnit. Nevkládej je znovu.",true);
    });
    const clear=button("Vymazat frontu",async()=>{
      if(!busy&&items.length&&win.confirm("Drobbek: Vymazat všechny čekající citace v tomto tématu?"))
        if(await queue("clear"))announce("Fronta citací vymazána.");
    });
    actions.append(addAll,clear,status);panel.append(title,list,actions);
    ta.insertAdjacentElement("beforebegin",panel);
    if(multi&&viewing)doc.body.append(jump);
    if(viewing)doc.body.append(flash);
    function render(){
      title.textContent="Fronta citací ("+items.length+")";
      list.replaceChildren();
      for(const item of items){
        const li=doc.createElement("li"),label=doc.createElement("span");
        const excerpt=item.text.replace(/\s+/g," ").slice(0,100);
        label.textContent=(item.author||"Příspěvek")+(item.partial?" · výběr":" · celý text")+" — "+excerpt+(item.text.length>100?"…":"");
        const remove=button("Odebrat",()=>queue("remove",{id:item.id}));remove.disabled=busy;
        li.append(label,remove);list.appendChild(li);
      }
      addAll.hidden=clear.hidden=list.hidden=title.hidden=!multi||!items.length;
      addAll.disabled=clear.disabled=busy||!items.length;
      panel.hidden=!items.length&&!status.textContent;
      jump.textContent="Citace ("+items.length+") – k odpovědi";jump.hidden=!multi||!items.length||!viewing;
      for(const c of controls)c.disabled=busy;
      for(const p of posts)if(p.addButton){
        const n=items.filter(x=>x.postId&&x.postId===p.postId).length;
        p.addButton.textContent=n?"+ Citace ("+n+")":"+ Citace";
      }
    }
    function selectionInfo(){
      const s=win.getSelection();
      if(!s||s.isCollapsed||s.rangeCount!==1)return null;
      const range=s.getRangeAt(0);
      const post=posts.find(p=>rangeWithin(range,p.content));
      if(!post || !endpointVisible(range.startContainer,post.content,win) || !endpointVisible(range.endContainer,post.content,win))return null;
      return {post,range:range.cloneRange()};
    }
    function itemFor(post,range){
      const text=extract(post.content,range);
      if(text===null){announce("Citace je příliš dlouhá (nejvýše 32 000 znaků).",true);return null;}
      if(!text?.trim()){announce("Ve výběru není žádný viditelný text k citování.",true);return null;}
      return {author:cleanAuthor(post.author),postId:post.postId,partial:Boolean(range),text};
    }
    function perform(post,range,add){
      const item=itemFor(post,range);
      if(!item)return;
      if(add){void queue("add",{item});}
      else{
        if(insert(ta,[item]))announce("Citace vložena do odpovědi.");
        else announce("Citace se nevejde do editoru nebo editor není dostupný.",true);
      }
    }
    for(const post of posts){
      if(!quick&&!multi)continue;
      const bar=doc.createElement("div");bar.className="dbb-quote-tools";
      if(quick)bar.append(button("RQ",()=>perform(post,null,false),"Citovat celý viditelný text do rychlé odpovědi"));
      if(multi){
        post.addButton=button("+ Citace",()=>{
          const info=selectionInfo();
          if(info?.post===post)perform(post,info.range,true);
          else perform(post,null,true);
        },"Přidat celý text příspěvku (nebo označený text v něm) do fronty");
        controls.push(post.addButton);bar.append(post.addButton);
      }
      post.content.insertBefore(bar,post.content.firstChild);
    }
    const floating=doc.createElement("div");floating.className="dbb-quote-float";floating.hidden=true;
    function useSelection(add){
      const info=selectionInfo()||selected;
      if(info){perform(info.post,info.range,add);win.getSelection()?.removeAllRanges();}
      floating.hidden=true;selected=null;
    }
    if(partial)floating.append(button("Citovat výběr",()=>useSelection(false)));
    if(multi){
      const b=button("+ Citace",()=>useSelection(true),"Přidat označenou část do fronty");
      controls.push(b);floating.append(b);
    }
    if(viewing&&(partial||multi)){
      doc.body.append(floating);
      floating.addEventListener("focusin",()=>selectionButtonFocus=true);
      floating.addEventListener("focusout",()=>{selectionButtonFocus=false;updateSelection();});
      function updateSelection(){
        if(frame)return;
        frame=win.requestAnimationFrame(()=>{
          frame=0;const info=selectionInfo();
          if(!info){if(!selectionButtonFocus){selected=null;floating.hidden=true;}return;}
          selected=info;
          const rect=info.range.getBoundingClientRect();
          if(rect.bottom<0||rect.top>win.innerHeight){floating.hidden=true;return;}
          floating.hidden=false;
          const w=floating.offsetWidth,h=floating.offsetHeight;
          floating.style.left=Math.max(8,Math.min(rect.left,win.innerWidth-w-8))+"px";
          floating.style.top=Math.max(8,rect.bottom+h+8<win.innerHeight?rect.bottom+5:rect.top-h-5)+"px";
        });
      }
      doc.addEventListener("selectionchange",updateSelection);
      doc.addEventListener("mouseup",updateSelection);
      doc.addEventListener("keyup",updateSelection);
      win.addEventListener("scroll",updateSelection,{passive:true});
      win.addEventListener("resize",updateSelection,{passive:true});
    }
    render();
    if(multi)void queue("get");
  }
  global.DrobbekQuotes={install,extract,format,insert,rangeWithin,postId,postContainer};
})(globalThis);
