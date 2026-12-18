/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(global){
  "use strict";
  const MAX_ITEMS=20, MAX_ITEM=32000, MAX_TOTAL=100000, TTL=2*60*60*1000;
  function createStore(now=()=>Date.now()){
    const tabs=new Map();
    function handle(message,sender){
      let url;
      try { url=new URL(sender?.url || sender?.tab?.url || ""); } catch { return {ok:false,error:"Neplatná stránka."}; }
      const tab=sender?.tab?.id, scope=message?.scope;
      if (!Number.isInteger(tab) || !/^https?:$/.test(url.protocol) ||
          !/\/(viewtopic|posting)\.php$/i.test(url.pathname) ||
          sender.frameId!==undefined && sender.frameId!==0 ||
          !Array.isArray(scope) || scope.length!==3 || scope[0]!==url.origin ||
          typeof scope[1]!=="string" || !scope[1].trim() || scope[1].length>128 ||
          typeof scope[2]!=="string" || !/^\d{1,20}$/.test(scope[2]) ||
          (url.searchParams.has("t") && url.searchParams.get("t")?.replace(/^0+/,"")!==scope[2])){
        return {ok:false,error:"Nelze ověřit téma pro citace."};
      }
      const stamp=now(), key=JSON.stringify(scope);
      for(const [id,scopes] of tabs){
        for(const [s,v] of scopes)if(stamp-v.time>TTL)scopes.delete(s);
        if(!scopes.size)tabs.delete(id);
      }
      let scopes=tabs.get(tab), state=scopes?.get(key);
      const old=state?.items || [];
      let items=old;
      const operation=message.operation;
      if(operation==="add"){
        const x=message.item;
        if(!x || typeof x.text!=="string" || !x.text.trim() || x.text.length>MAX_ITEM ||
          typeof x.author!=="string" || x.author.length>128 || typeof x.postId!=="string" ||
          x.postId.length>32 || (x.postId && !/^\d+$/.test(x.postId)) ||
          typeof x.partial!=="boolean")return {ok:false,error:"Citace je prázdná nebo příliš dlouhá."};
        if(old.some(v=>v.postId===x.postId && v.author===x.author && v.text===x.text))
          return {ok:true,items:old.slice(),duplicate:true};
        if(old.length>=MAX_ITEMS || old.reduce((n,v)=>n+v.text.length,0)+x.text.length>MAX_TOTAL)
          return {ok:false,error:"Fronta je plná. Nejdříve vlož nebo odeber některé citace."};
        items=[...old,{id:global.crypto.getRandomValues(new Uint32Array(4)).join("-"),author:x.author,postId:x.postId,text:x.text,partial:x.partial}];
      }else if(operation==="remove"){
        items=old.filter(v=>v.id!==message.id);
      }else if(operation==="clear"){
        items=[];
      }else if(operation==="consume"){
        if(!Array.isArray(message.ids)||message.ids.length>MAX_ITEMS)return {ok:false,error:"Neplatný výběr citací."};
        const ids=new Set(message.ids);
        items=old.filter(v=>!ids.has(v.id));
      }else if(operation!=="get")return {ok:false,error:"Neznámá akce."};
      if(items.length){
        if(!scopes){scopes=new Map();tabs.set(tab,scopes);}
        // Never evict an active queue just because a tab visits a new topic.
        if(!state && scopes.size>=8)return {ok:false,error:"V této kartě je otevřeno příliš mnoho front citací."};
        scopes.set(key,{items,time:stamp});
      }else if(scopes){
        scopes.delete(key);if(!scopes.size)tabs.delete(tab);
      }
      return {ok:true,items:items.slice()};
    }
    return {handle,removeTab:id=>tabs.delete(id)};
  }
  global.DrobbekQuoteQueue={createStore,MAX_ITEMS,MAX_ITEM,MAX_TOTAL};
})(globalThis);
