/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(g){
  "use strict";
  const I=g.DrobbekTopicIndex;
  function collect(doc) {
    return [...doc.querySelectorAll("a.topictitle[href]")].map(a=>({title:a.textContent,href:a.getAttribute("href")}));
  }
  async function record(doc,href,topics=collect(doc),sourceUrl=href) {
    const p=I.page(href);
    if(!p || p.kind!=="viewforum" || browser.extension?.inIncognitoContext) return;
    const user=g.DrobbekDrafts.account(doc,new URL(href).origin);
    if(!user || !topics.length) return;
    return browser.runtime.sendMessage({type:"topicIndexAdd",user,sourceUrl,topics:topics.slice(0,I.MAX_ROWS)});
  }
  function install(ta,href=g.location.href) {
    if(browser.extension?.inIncognitoContext) return;
    const ctx=g.DrobbekDrafts.identify(ta,href), p=I.page(href);
    if(!ctx || ctx.kind!=="new" || !p || p.kind!=="posting" || p.forum!==ctx.target || !ctx.subject) return;
    const input=ctx.subject, doc=input.ownerDocument, w=doc.defaultView;
    if(input.dataset.drobbekTopicCheck) return;
    input.dataset.drobbekTopicCheck="1";
    const panel=doc.createElement("div"); panel.className="dbb-topic-check";
    const status=doc.createElement("div"); status.setAttribute("role","status");
    const list=doc.createElement("ul");
    const actions=doc.createElement("div");
    const section=doc.createElement("a"); section.textContent="Otevřít sekci"; section.href=p.base+"viewforum.php?f="+p.forum; section.target="_blank"; section.rel="noopener noreferrer";
    const clear=doc.createElement("button"); clear.type="button"; clear.textContent="Smazat index sekce";
    actions.append(section,clear); panel.append(status,list,actions);
    input.insertAdjacentElement("afterend",panel);
    let rows=[], loaded=false, failed=false, timer, generation=0, stopped=false;
    const date=n=>new Date(n).toLocaleDateString("cs-CZ");
    function render() {
      if(stopped) return;
      clear.disabled=!loaded || !rows.length;
      list.replaceChildren();
      if(!loaded) {status.textContent="Drobbek: načítám lokální index…"; return;}
      if(failed) {status.textContent="Drobbek: lokální index se nepodařilo načíst."; return;}
      const valid=rows.filter(r=>r.seen>Date.now()-I.TTL);
      if(!valid.length) {status.textContent="Drobbek: index této sekce je zatím prázdný. Otevři výpis témat nebo použij generátor seznamů. Bez indexu nelze duplicity posoudit."; return;}
      let oldest=Infinity, newest=0;
      for(const row of valid){oldest=Math.min(oldest,row.seen);newest=Math.max(newest,row.seen);}
      const query=I.normalize(input.value), results=I.rank(input.value,valid);
      const freshness="Index: "+valid.length+" témat, data "+date(oldest)+(date(oldest)!==date(newest)?"–"+date(newest):"")+". "+(oldest<Date.now()-I.STALE?"Část dat je starší než 7 dní. ":"")+"Index nemusí obsahovat všechna témata.";
      status.textContent=(query.length<3?"Zadej název tématu. ":results.length?"Možné duplicity – ověř ručně. ":"V indexu nebyla nalezena podobná témata. ")+freshness;
      for(const r of results) {
        const li=doc.createElement("li"), link=doc.createElement("a"), meta=doc.createElement("span");
        link.href=p.base+"viewtopic.php?t="+r.id; link.target="_blank"; link.rel="noopener noreferrer"; link.textContent=r.title;
        meta.textContent=" — "+(r.identical?"shoda normalizovaného názvu":r.score+" % podobnosti")+" · "+date(r.seen);
        li.append(link,meta);list.appendChild(li);
      }
    }
    async function read(){
      const n=++generation;
      try {
        const res=await browser.runtime.sendMessage({type:"topicIndexRead",user:ctx.user});
        if(stopped || n!==generation) return;
        failed=!res?.ok; rows=res?.ok && Array.isArray(res.rows)?res.rows:[];
      } catch {if(stopped || n!==generation)return;failed=true;rows=[];}
      loaded=true;render();
    }
    input.addEventListener("input",()=>{w.clearTimeout(timer);timer=w.setTimeout(render,250);});
    clear.addEventListener("click",async()=>{
      if(!w.confirm("Drobbek: Smazat lokální index této sekce? Témata na fóru se nezmění.")) return;
      try { await browser.runtime.sendMessage({type:"topicIndexClear",user:ctx.user}); } catch {}
      await read();
    });
    const onChanged=(changes,area)=>{if(area==="local" && changes[I.KEY]) void read();};
    browser.storage.onChanged.addListener(onChanged);
    w.addEventListener("pagehide",e=>{if(e.persisted)return;stopped=true;browser.storage.onChanged.removeListener(onChanged);w.clearTimeout(timer);});
    render(); void read(); return {panel,render,read};
  }
  g.DrobbekTopicCheck={collect,record,install};
})(globalThis);
