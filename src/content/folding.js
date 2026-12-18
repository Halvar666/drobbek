/* SPDX-License-Identifier: MPL-2.0 */
(function(g){
  "use strict";
  function target(node,body) {
    // Classic phpBB puts a heading and a single body cell in a separate table.
    // Warforum also uses .quote on multi-cell lock/thanks panels.
    if(node.closest(".hiddencontent,.hidetext,.signature,.dbb-view-signature,[hidden]"))return null;
    if(node.tagName==="TD"){
      const table=node.closest("table");
      if(!table || !body.contains(table) || table===body || node.parentElement.cells.length!==1 ||
         table.querySelector("td[rowspan],img[src*='war_lock'],.hiddencontent,.hidetext")) return null;
      return table;
    }
    if(node.querySelector("[hidden], [style*='display: none'], [style*='display:none']")) return null;
    return node;
  }
  function attach(block,kind,limit) {
    const doc=block.ownerDocument, w=doc.defaultView;
    const box=doc.createElement("div"),button=doc.createElement("button");
    box.className="dbb-fold-box";
    button.type="button";button.className="dbb-fold-toggle";
    const label=kind==="code"?"CODE":"citaci";
    let expanded=false;
    function paint(){
      const long=block.getBoundingClientRect().height>limit+1;
      button.hidden=!long;
      box.style.maxHeight=long&&!expanded?limit+"px":"none";
      box.style.overflow=long&&!expanded?"hidden":"visible";
      button.textContent=(expanded?"Sbalit ":"Rozbalit ")+label;
      button.setAttribute("aria-expanded",String(!long||expanded));
    }
    block.parentNode.insertBefore(box,block);box.appendChild(block);
    box.insertAdjacentElement("afterend",button);
    button.addEventListener("click",()=>{
      expanded=!expanded;paint();
      if(!expanded && button.getBoundingClientRect().top<0)box.scrollIntoView({block:"start"});
    });
    box.addEventListener("focusin",()=>{if(!expanded&&!button.hidden){expanded=true;paint();}});
    new w.ResizeObserver(paint).observe(block);
    paint();
    return {box,button,paint};
  }
  function install(doc,settings,posts){
    if(!settings.foldCode&&!settings.foldQuotes)return;
    const limit=Math.min(1200,Math.max(100,Number(settings.foldHeight)||300));
    const selected=new Set();
    for(const post of posts){
      const body=post.classic?post.body:post.body.querySelector(".content")||post.body;
      for(const node of body.querySelectorAll(".quote,blockquote,.code,.codebox,pre")){
        if(node.closest(".dbb-fold-box")||post.signature?.contains(node))continue;
        const code=node.matches(".code,.codebox,pre");
        if(code?!settings.foldCode:!settings.foldQuotes)continue;
        const block=target(node,body);
        if(!block||selected.has(block)||block.closest(".dbb-fold-box"))continue;
        selected.add(block);
        attach(block,code?"code":"quote",limit);
      }
    }
  }
  g.DrobbekFolding={install,attach,target};
})(globalThis);
