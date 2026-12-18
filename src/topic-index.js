/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(g){
  "use strict";
  const KEY = "drobbekTopicIndexV1", TTL = 30*86400000, STALE = 7*86400000;
  const MAX_ROWS = 16000, MAX_TITLE = 250, MAX_SCOPES = 24;
  const digits = s => /^\d{1,15}$/.test(String(s || "")) && Number(s)>0 ? String(Number(s)) : "";
  function page(href) {
    try {
      const u = new URL(href);
      if (!/^https?:$/.test(u.protocol) || u.username || u.password ||
          !/^(?:[\w-]+\.)*warforum\.xyz$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/^(.*\/)(viewforum|posting)\.php$/i);
      if (!m) return null;
      const values = [...u.searchParams.getAll("f"),...u.searchParams.getAll("forum_id")].map(digits);
      const forum = values[0];
      if (!forum || !values.every(v=>v === forum)) return null;
      const kind = m[2].toLowerCase();
      if (kind === "posting" && u.searchParams.get("mode") !== "newtopic") return null;
      return {base:u.origin+m[1], forum, kind};
    } catch { return null; }
  }
  function scope(p,user) {
    if (!p || typeof user !== "string" || !user.trim() || user.length > 128) return "";
    return JSON.stringify([p.base,p.forum,user.trim().normalize("NFC")]);
  }
  function topic(title,href,base) {
    try {
      if (typeof title !== "string" || typeof href !== "string" || href.length > 4000) return null;
      const url = new URL(href,base), expected = new URL("viewtopic.php",base);
      if (url.origin !== expected.origin || url.pathname !== expected.pathname || url.username || url.password) return null;
      const ids = url.searchParams.getAll("t").map(digits), id = ids[0];
      if (!id || !ids.every(v=>v===id)) return null;
      const name = title.trim().replace(/\s+/gu," ").slice(0,MAX_TITLE);
      return name ? {id,title:name} : null;
    } catch { return null; }
  }
  function normalize(s) {
    // Same Roman numeral equivalence as the existing harvest tool, with Unicode
    // letters preserved and no changes to the established harvest algorithm.
    const roman = ["i","ii","iii","iv","v","vi","vii","viii","ix","x","xi","xii","xiii","xiv","xv","xvi","xvii","xviii","xix","xx"];
    return String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu," ").trim().split(/\s+/).map(w=>{
        const i=roman.indexOf(w); return i<0?w:String(i+1);
      }).join(" ");
  }
  function grams(s) {
    const set=new Set(); for(let i=0;i<s.length-2;i++) set.add(s.slice(i,i+3)); return set;
  }
  function dice(a,b) {
    if (!a.size || !b.size) return 0;
    let n=0; for(const x of a) if(b.has(x)) n++;
    return 2*n/(a.size+b.size);
  }
  function rank(query, rows, limit=8) {
    const q=normalize(query);
    if(q.length<3) return [];
    const words=new Set(q.split(" ")), gq=grams(q);
    const out=[];
    for(const row of rows) {
      const n=normalize(row.title);
      if(!n) continue;
      const identical=q===n;
      const score=identical?100:Math.min(99,Math.round(100*Math.max(
        dice(words,new Set(n.split(" "))),dice(gq,grams(n))
      )));
      if(identical || q.length>=5 && score>=65) out.push({...row,score,identical});
    }
    return out.sort((a,b)=>b.score-a.score || b.seen-a.seen || a.title.localeCompare(b.title,"cs")).slice(0,limit);
  }
  function prune(raw, now=Date.now()) {
    const all=[];
    for(const [key,rec] of Object.entries(raw||{})) {
      if(!rec || !Array.isArray(rec.rows)) continue;
      for(const row of rec.rows) {
        if(typeof row.title==="string" && row.title.length<=MAX_TITLE && digits(row.id) &&
           Number.isFinite(row.seen) && row.seen>now-TTL && row.seen<=now+60000) all.push({key,row});
      }
    }
    all.sort((a,b)=>b.row.seen-a.row.seen);
    const out=Object.create(null);
    let count=0;
    for(const {key,row} of all) {
      if(count>=MAX_ROWS) break;
      if(!out[key]) {
        if(Object.keys(out).length>=MAX_SCOPES) continue;
        out[key]={rows:[]};
      }
      out[key].rows.push(row); count++;
    }
    return out;
  }
  function merge(old,key,rows,now=Date.now()) {
    const data=prune(old,now), map=new Map((data[key]?.rows||[]).map(r=>[r.id,r]));
    // Last observed title wins; never delete unseen topics on partial scans.
    for(const row of rows) map.set(row.id,{...row,seen:now});
    data[key]={rows:[...map.values()]};
    return prune(data,now);
  }
  async function handle(msg,sender,storage,now=Date.now()) {
    const p=page(sender?.url);
    if(!p || sender.frameId!==0 || sender.tab?.incognito) return {ok:false};
    const key=scope(p,msg.user);
    if(!key) return {ok:false};
    const stored=await storage.get(KEY);
    if(msg.type==="topicIndexRead" && p.kind==="posting") return {ok:true,rows:prune(stored[KEY],now)[key]?.rows||[]};
    if(msg.type==="topicIndexClear" && p.kind==="posting") {
      const data=prune(stored[KEY],now); delete data[key]; await storage.set({[KEY]:data}); return {ok:true};
    }
    if(msg.type!=="topicIndexAdd" || p.kind!=="viewforum" || !Array.isArray(msg.topics) || msg.topics.length>MAX_ROWS*2) return {ok:false};
    // The existing moderator harvest may select a subforum of the current
    // listing; restrict this to the same origin and forum installation.
    const target=page(msg.sourceUrl || sender.url);
    if(!target || target.kind!=="viewforum" || target.base!==p.base) return {ok:false};
    const targetKey=scope(target,msg.user), rows=[];
    for(const t of msg.topics) {
      const row=topic(t?.title,t?.href,target.base); if(row) rows.push(row);
      if(rows.length>=MAX_ROWS) break;
    }
    if(rows.length) await storage.set({[KEY]:merge(stored[KEY],targetKey,rows,now)});
    return {ok:true,count:rows.length};
  }
  g.DrobbekTopicIndex={KEY,TTL,STALE,MAX_ROWS,page,scope,topic,normalize,rank,prune,merge,handle};
})(globalThis);
