/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function(g){
  "use strict";
  const hosts = /^(?:www\.)?warforum\.(?:xyz|cz)$/i;
  const skip = ".code,code,pre,.signature,.hiddencontent,.hidetext,[hidden],[aria-hidden='true'],.dbb-quote-tools,.dbb-imgcode-controls";
  const originals = new WeakMap();
  const maxRequests = 24, maxHead = 65536;
  const clean = s => String(s || "").trim();
  function target(href, base){
    try {
      const current = new URL(base), u = new URL(href,current);
      if (!hosts.test(current.hostname) || !hosts.test(u.hostname) ||
          !/^https?:$/.test(current.protocol) || !/^https?:$/.test(u.protocol) ||
          u.username || u.password || u.port || current.port ||
          current.pathname !== "/viewtopic.php" || u.pathname !== current.pathname) return null;
      if ([...u.searchParams.keys()].some(k=>!["t","p","start","sid","highlight"].includes(k))) return null;
      let key = "", id = "";
      for (const k of ["t","p"]){
        const values = u.searchParams.getAll(k);
        if (!values.length) continue;
        if (values.length!==1 || !/^[1-9]\d{0,14}$/.test(values[0])) return null;
        key = k; id = values[0];
      }
      if (!key) return null;
      // Use the active forum origin even for links left over from an older
      // Warforum domain. Never forward a session ID or user-supplied query.
      return current.origin + "/viewtopic.php?" + key + "=" + id;
    } catch { return null; }
  }
  function title(text){
    const m = clean(text).replace(/\s+/gu," ").match(/^(.+?)\s+Zobrazit téma\s*-\s*W\.A\.R\.\s*fórum$/iu);
    return m && m[1].length <= 300 ? m[1] : "";
  }
  function decodeTitle(bytes, contentType, parse){
    // Decode the head only. The parser sees a title element and no resources.
    const ascii = new TextDecoder("latin1").decode(bytes);
    const charset = s => s.match(/charset\s*=\s*["']?([a-z0-9_-]+)/i)?.[1];
    const declared = charset(contentType) || charset(ascii) || "utf-8";
    const enc = {win1250:"windows-1250","win-1250":"windows-1250",cp1250:"windows-1250",latin2:"iso-8859-2"}[declared.toLowerCase()] || declared;
    const html = new TextDecoder(enc,{fatal:true}).decode(bytes);
    const m = html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i);
    if (!m || m[1].length>4096) return "";
    return title(parse("<title>"+m[1]+"</title>","text/html").title);
  }
  async function fetchTitle(url,signal,fetcher=g.fetch,parse=(s,m)=>new DOMParser().parseFromString(s,m)){
    const timeout = new AbortController();
    const timer = setTimeout(()=>timeout.abort(),8000);
    const abort = ()=>timeout.abort();
    signal?.addEventListener("abort",abort,{once:true});
    if (signal?.aborted) abort();
    let reader;
    try {
      const resp = await fetcher(url,{credentials:"same-origin",redirect:"error",cache:"no-cache",signal:timeout.signal});
      const ct = resp.headers.get("content-type") || "";
      if (resp.status===429 || resp.status===503) {
        void resp.body?.cancel().catch(()=>{}); return null;
      }
      if (!resp.ok || resp.url !== url || !/^text\/html(?:\s*;|$)/i.test(ct)) {
        await resp.body?.cancel(); return "";
      }
      reader = resp.body?.getReader();
      if (!reader) return "";
      const bytes = new Uint8Array(maxHead);
      let length = 0;
      while(length < maxHead){
        const {value,done} = await reader.read();
        if (done) break;
        const chunk = value.subarray(0,maxHead-length);
        bytes.set(chunk,length); length += chunk.length;
        const head = new TextDecoder("latin1").decode(bytes.subarray(0,length));
        if (/<\/title\s*>/i.test(head) && /<\/head\s*>/i.test(head)) break;
      }
      // Ignore everything beyond the title (including a possibly incomplete
      // multibyte character in the response's final, unused chunk).
      const head = bytes.subarray(0,length);
      const ascii = new TextDecoder("latin1").decode(head);
      const end = ascii.search(/<\/title\s*>/i);
      if (end < 0) return "";
      // Include meta charset declarations found elsewhere in the head.
      const encodingHint = ct + ( /charset\s*=/i.test(ct) ? "" :
        ";" + (ascii.match(/charset\s*=\s*["']?[a-z0-9_-]+/i)?.[0] || ""));
      return decodeTitle(head.subarray(0,end+ascii.slice(end).match(/^<\/title\s*>/i)[0].length),encodingHint,parse);
    } catch { return ""; }
    finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort",abort);
      if (reader) void reader.cancel().catch(()=>{});
    }
  }
  function rawLabel(a,base){
    if (a.childNodes.length!==1 || a.firstChild.nodeType!==3 || a.closest(skip)) return false;
    const s = clean(a.textContent), href = clean(a.getAttribute("href"));
    if (!s || !href) return false;
    try {
      const u = new URL(href,base), resolved = u.href;
      const candidates = [href,resolved,resolved.replace(/^https?:\/\//i,"")];
      if(candidates.includes(s)) return true;
      if (/^(?:https?:\/\/|www\.)/i.test(s) && /(?:\.\.\.|…)/.test(s)) {
        const parts = s.split(/(?:\.\.\.|…)/);
        return parts.length===2 && parts[0].length>12 && parts[1].length>2 &&
          candidates.some(x=>x.startsWith(parts[0])&&x.endsWith(parts[1]));
      }
    } catch {}
    return false;
  }
  function originalLabel(a){ return originals.get(a)?.text ?? null; }
  function originalText(node){
    if(originals.has(node))return originals.get(node).text;
    if(node.nodeType===3)return node.nodeValue ?? node.textContent;
    return Array.from(node.childNodes || [],originalText).join("");
  }
  function visible(a,win,body){
    for(let n=a;n;n=n.parentElement){
      if(n.hidden || n.tagName==="DETAILS"&&!n.open)return false;
      const s=win.getComputedStyle(n);
      if(s.display==="none"||s.visibility==="hidden"||s.visibility==="collapse")return false;
      if(n===body)return true;
    }
    return false;
  }
  async function install(doc,settings,posts,base=g.location.href,resolve=fetchTitle,delay=ms=>new Promise(r=>setTimeout(r,ms))){
    if(settings.internalLinkNames===false || !target("/viewtopic.php?t=1",base))return 0;
    const win=doc.defaultView, groups=new Map(), pending=new AbortController();
    const stop=()=>pending.abort();
    win.addEventListener("pagehide",stop,{once:true});
    try{
      for(const post of posts){
        const body=post.classic?post.body:post.body.querySelector(".content")||post.body;
        // Only a post's body, never the navigation, signatures or controls.
        for(const a of body.querySelectorAll("a[href]")){
          const href=a.getAttribute("href"), url=target(href,base);
          if(!url || originals.has(a) || !rawLabel(a,base) || !visible(a,win,body))continue;
          if(!groups.has(url))groups.set(url,[]);
          groups.get(url).push({a,href,text:a.textContent});
        }
      }
      // Reuse the current page's title for links to its topic/post.
      const current = target(base,base), currentTitle = title(doc.title);
      let count=0, requests=0;
      for(const [url,links] of groups){
        if(pending.signal.aborted)break;
        let name="";
        if(url===current && currentTitle)name=currentTitle;
        else if(requests<maxRequests){
          if(requests++)await delay(400);
          if(pending.signal.aborted)break;
          try{name=await resolve(url,pending.signal)}catch{}
          if(name===null)break; // Server is asking us to slow down or unavailable.
        }
        if(!name || pending.signal.aborted)continue;
        for(const {a,href,text} of links){
          if(!a.isConnected || a.getAttribute("href")!==href || a.textContent!==text ||
            a.closest(skip) || originals.has(a))continue;
          originals.set(a,{text});
          a.textContent=name;
          a.setAttribute("title",href);
          count++;
        }
      }
      return count;
    }finally{win.removeEventListener("pagehide",stop);}
  }
  g.DrobbekInternalLinks={target,title,decodeTitle,fetchTitle,rawLabel,originalLabel,originalText,install};
})(globalThis);
