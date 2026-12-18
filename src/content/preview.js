/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function (global) {
  "use strict";
  // A deliberately small BBCode renderer. No user-controlled HTML is parsed.
  const supported = new Set(["b","i","u","quote","code","list","url","img","spoiler"]);
  const protectedTags = new Set(["code","img"]);
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  function safeLink(raw) {
    const s = String(raw || "").trim();
    if (!/^https?:\/\//i.test(s) || /[\s"'<>\x00-\x1f\x7f]/.test(s)) return null;
    try {
      const u = new URL(s);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null;
    } catch { return null; }
  }
  function render(doc, input, bb = global.DrobbekBB) {
    const text = String(input ?? "");
    const root = doc.createDocumentFragment();
    const smiles = new Map(bb.SMILES);
    const smilePattern = new RegExp([...smiles.keys()].sort((a,b)=>b.length-a.length).map(escapeRe).join("|") + "|\\r?\\n", "g");
    const tokens = [];
    const stack = [];
    let protectedTag = null;
    // Match quote attributes as text, never as HTML.
    const re = /\[(\/)?(\*|[a-z]+)(?:=("[^"\r\n]*"|'[^'\r\n]*'|[^\]\r\n]*))?\]/gi;
    for (const match of text.matchAll(re)) {
      const name = match[2].toLowerCase(), close = Boolean(match[1]);
      if (protectedTag && !(close && name === protectedTag)) continue;
      if (!supported.has(name) && name !== "*") continue;
      const t = {name, close, arg:match[3], at:match.index, end:match.index+match[0].length, pair:-1};
      const index = tokens.push(t)-1;
      if (name === "*") continue;
      if (!close) {
        stack.push(index);
        if (protectedTags.has(name)) protectedTag = name;
      } else {
        const open = stack[stack.length-1];
        if (open !== undefined && tokens[open].name === name) {
          stack.pop(); tokens[open].pair = index; t.pair = open;
        }
        if (protectedTag === name) protectedTag = null;
      }
    }
    const addText = (parent, raw) => {
      let start = 0;
      smilePattern.lastIndex = 0;
      for (const m of raw.matchAll(smilePattern)) {
        if (start < m.index) parent.appendChild(doc.createTextNode(raw.slice(start,m.index)));
        if (smiles.has(m[0])) {
          const img = doc.createElement("img");
          img.className = "dbb-smile"; img.alt = m[0];
          img.src = bb.SMILES_URL_BASE + smiles.get(m[0]);
          img.referrerPolicy = "no-referrer";
          parent.appendChild(img);
        } else parent.appendChild(doc.createElement("br"));
        start = m.index + m[0].length;
      }
      if (start < raw.length) parent.appendChild(doc.createTextNode(raw.slice(start)));
    };
    function section(parent, a, b, start, end, depth, isList = false) {
      // Bounded recursion for maliciously deep or malformed BBCode.
      if (depth > 32) { addText(parent,text.slice(start,end)); return; }
      let pos = start, child = parent;
      const content = raw => {
        if (!raw) return;
        if (isList && child === parent) {
          if (!raw.trim()) return;
          child = doc.createElement("li"); parent.appendChild(child);
        }
        addText(child,raw);
      };
      for (let i=a; i<b; i++) {
        const t = tokens[i];
        if (t.at < pos || t.at >= end) continue;
        content(text.slice(pos,t.at));
        if (isList && t.name === "*" && !t.close) {
          child = doc.createElement("li"); parent.appendChild(child);
          pos=t.end; continue;
        }
        if (t.close || t.pair < 0 || t.pair >= b || t.name === "*") {
          content(text.slice(t.at,t.end)); pos=t.end; continue;
        }
        const closing=tokens[t.pair];
        const raw=text.slice(t.end,closing.at);
        if (isList && child === parent) { child=doc.createElement("li"); parent.appendChild(child); }
        const arg = t.arg?.replace(/^"(.*)"$|^'(.*)'$/,"$1$2");
        if (t.name === "url" || t.name === "img") {
          const url = safeLink(t.name === "url" ? (arg ?? raw) : raw);
          if (!url) child.appendChild(doc.createTextNode(text.slice(t.at,closing.end)));
          else if (t.name === "img") {
            const img = doc.createElement("img");
            img.src = url; img.alt = ""; img.referrerPolicy = "no-referrer";
            child.appendChild(img);
          } else {
            const link = doc.createElement("a");
            link.href=url; link.target="_blank"; link.rel="noopener noreferrer";
            if (arg === undefined) link.textContent=raw;
            else section(link,i+1,t.pair,t.end,closing.at,depth+1);
            child.appendChild(link);
          }
        } else if (t.name === "code") {
          const pre = doc.createElement("pre"), code = doc.createElement("code");
          code.textContent=raw; pre.appendChild(code); child.appendChild(pre);
        } else {
          const el = doc.createElement({b:"strong",i:"em",u:"u",quote:"blockquote",list:"ul",spoiler:"details"}[t.name]);
          if (t.name === "spoiler") {
            const summary=doc.createElement("summary");
            summary.textContent=arg || "Spoiler";
            el.appendChild(summary);
          }
          if (t.name === "quote") {
            el.className="dbb-quote";
            if (arg) {
              const author=doc.createElement("div"); author.className="dbb-qwho";
              author.textContent=arg; el.appendChild(author);
            }
          }
          section(el,i+1,t.pair,t.end,closing.at,depth+1,t.name==="list");
          child.appendChild(el);
        }
        i=t.pair; pos=closing.end;
      }
      content(text.slice(pos,end));
    }
    section(root,0,tokens.length,0,text.length,0);
    return root;
  }
  global.DrobbekPreview = {render, safeLink};
})(globalThis);
