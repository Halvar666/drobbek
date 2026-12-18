/* Warforum FI Black 3D post layout, with a conservative modern phpBB fallback.
 * All modifications are reversible; never hide arbitrary ancestor tables. */
(function(global){
  "use strict";
  const CL = {
    rank: "dbb-view-rank",
    avatar: "dbb-view-avatar",
    signature: "dbb-view-signature",
    details: "dbb-view-details",
    wrapper: "dbb-view-wrapper",
    filtered: "dbb-view-filtered"
  };
  const FILTERS = new Set(["all","links","nolinks","mods","my","myreact"]);
  const states = new WeakMap();
  const isTag = (el, name) => el?.tagName === name;
  const hasClass = (el, name) => Boolean(el?.classList?.contains(name));
  const childElements = el => Array.from(el?.children || []);
  const childNodes = el => Array.from(el?.childNodes || []);
  const clean = text => String(text || "").trim();
  const norm = text => clean(text).normalize("NFC").toLocaleLowerCase("cs");
  const fold = text => norm(text).normalize("NFD").replace(/\p{M}/gu, "");
  const firstChildMatching = (el, predicate) => childElements(el).find(predicate) || null;

  function findOuterBodies(cell){
    const bodies = Array.from(cell.querySelectorAll("td.postbody"));
    if (isTag(cell,"TD") && hasClass(cell,"postbody")) bodies.unshift(cell);
    return bodies.filter(body => !bodies.some(other => other !== body && other.contains(body)));
  }

  function rankText(details){
    // Classic Warforum: the rank label is the direct text before the first BR.
    const fragments = [];
    for (const node of childNodes(details)){
      if (isTag(node,"BR") || isTag(node,"IMG") || isTag(node,"A")) break;
      fragments.push(node.textContent || "");
    }
    return clean(fragments.join(""));
  }

  function moderatorRank(rank){
    // Unlike the old WebExtension, inspect the author's rank, not their post.
    return /(?:^|[^a-z0-9])(?:super\s*moderator|moderator(?:ka)?|administrat[oó]r(?:ka)?|admin|supermod)(?:$|[^a-z0-9])/i.test(fold(rank));
  }

  function signatureCell(body){
    if (!isTag(body,"TD")) return null;
    const row = body.parentElement;
    const next = row?.nextElementSibling;
    if (!isTag(row,"TR") || !isTag(next,"TR")) return null;
    const cells = childElements(next);
    if (cells.length !== 1 || !isTag(cells[0],"TD") || !hasClass(cells[0],"genmed")) return null;
    // The following, dedicated signature row has a final .postdetails span
    // for the forum's edit history; preserve that span even if it is empty.
    if (!firstChildMatching(cells[0], e => isTag(e,"SPAN") && hasClass(e,"postdetails"))) return null;
    return cells[0];
  }

  function classicPosts(doc){
    const posts = [];
    const seen = new Set();
    for (const nick of doc.querySelectorAll("table.forumline span.name")){
      const profile = nick.closest("td");
      const row = profile?.parentElement;
      if (!profile || nick.parentElement !== profile || !isTag(row,"TR") || seen.has(row)) continue;
      const table = row.closest("table");
      if (!hasClass(table,"forumline")) continue;
      const details = firstChildMatching(profile, e => isTag(e,"SPAN") && hasClass(e,"postdetails"));
      const cells = childElements(row);
      const index = cells.indexOf(profile);
      const main = cells[index + 1];
      if (!details || !isTag(main,"TD") || !hasClass(profile,"row1") && !hasClass(profile,"row2")) continue;
      const bodies = findOuterBodies(main);
      if (bodies.length !== 1) continue;

      const body = bodies[0];
      const rank = rankText(details);
      const rows = [row];
      // The profile cell spans two rows: the content row and its own footer.
      // Only include locally verified rows, never the outer table or another post.
      let following = row.nextElementSibling;
      const footerCells = childElements(following);
      if (Number(profile.getAttribute("rowspan")) === 2 &&
          isTag(following,"TR") && footerCells.length === 1 &&
          isTag(footerCells[0],"TD") &&
          (hasClass(footerCells[0],"row1") || hasClass(footerCells[0],"row2")) &&
          !following.querySelector("span.name")){
        rows.push(following);
        following = following.nextElementSibling;
      }
      const spacerCells = childElements(following);
      if (isTag(following,"TR") && spacerCells.length === 1 &&
          hasClass(spacerCells[0],"spacerow")) rows.push(following);

      seen.add(row);
      posts.push({
        classic:true, row, rows, nick, author:clean(nick.textContent),
        profile, details, rank, isMod:moderatorRank(rank), body,
        signature:signatureCell(body)
      });
    }
    return posts;
  }

  function modernPosts(doc){
    const candidates = Array.from(doc.querySelectorAll("div.post, article.post"));
    const posts = [];
    for (const root of candidates){
      if (candidates.some(other => other !== root && other.contains(root))) continue;
      const body = root.querySelector(".postbody");
      const nick = root.querySelector(".username, .username-coloured, .postauthor, .name");
      if (!body || !nick) continue;
      const profile = root.querySelector(".postprofile");
      const rank = clean(profile?.querySelector(".rank, .rank-title")?.textContent);
      posts.push({classic:false, row:root, rows:[root], nick, author:clean(nick.textContent),
        profile, details:profile, rank, isMod:moderatorRank(rank), body,
        signature:root.querySelector(".signature")});
    }
    return posts;
  }

  function collectPosts(doc){
    const classic = classicPosts(doc);
    return classic.length ? classic : modernPosts(doc);
  }

  function mark(node, name){
    if (node?.classList) node.classList.add(name);
  }
  function markRank(post){
    const direct = childElements(post.details).filter(e => isTag(e,"IMG"));
    // Warforum rank images are in /frcky. Fallback only to a first direct
    // image in the validated author cell, never to an image in a post.
    const rank = direct.find(e => /(?:^|\/)frcky\//i.test(e.getAttribute("src") || "")) || direct[0];
    mark(rank, CL.rank);
    return rank || null;
  }

  function markAvatar(post){
    const details = post.details;
    const rank = childElements(details).find(e =>
      isTag(e,"IMG") && /(?:^|\/)frcky\//i.test(e.getAttribute("src") || "")) ||
      childElements(details).find(e => isTag(e,"IMG"));
    // On the current theme avatars are the next image after the rank, usually
    // inside an anchor. Do not select any image after the user detail text.
    for (const node of childNodes(details)){
      if (node.nodeType === 3 && /^\s*Založen/i.test(node.textContent || "")) break;
      if (hasClass(node,CL.details)) break;
      if (node === rank) continue;
      if (isTag(node,"A") && node.querySelector("img") && !clean(node.textContent)){
        mark(node, CL.avatar);
        break;
      }
      if (isTag(node,"IMG") && rank){
        mark(node, CL.avatar);
        break;
      }
    }
  }

  function wrapNodes(doc, container, nodes, className){
    if (!nodes.length) return null;
    const wrapper = doc.createElement("span");
    wrapper.className = CL.wrapper + " " + className;
    container.insertBefore(wrapper, nodes[0]);
    for (const node of nodes) wrapper.appendChild(node);
    return wrapper;
  }
  function markDetails(doc, post){
    const details = post.details;
    if (firstChildMatching(details, e => hasClass(e,CL.details))) return;
    const nodes = childNodes(details);
    let start = nodes.findIndex(n => n.nodeType === 3 && /^\s*Založen/i.test(n.textContent || ""));
    if (start < 0) return; // do not hide ambiguous author markup
    if (start > 0 && isTag(nodes[start - 1],"BR")) start--;
    wrapNodes(doc, details, nodes.slice(start), CL.details);
  }
  function markSignature(doc, post){
    const cell = post.signature;
    if (!cell || firstChildMatching(cell,e => hasClass(e,CL.signature))) return;
    const nodes = childNodes(cell);
    const edit = nodes.findIndex(n => isTag(n,"SPAN") && hasClass(n,"postdetails"));
    if (edit < 0) return;
    const signature = nodes.slice(0, edit);
    // Warforum separates a signature with underscores. A row containing only
    // an edit note must not be hidden along with signatures.
    if (!/_{5,}/.test(signature.map(n => n.textContent || "").join(""))) return;
    wrapNodes(doc, cell, signature, CL.signature);
  }
  function getState(doc){
    let state = states.get(doc);
    if (!state){ state = {view:{}, activeFilter:"all", author:null}; states.set(doc,state); }
    return state;
  }
  function updateStyles(doc, state){
    let style = doc.getElementById("drobbek-view-style");
    if (!style){
      style = doc.createElement("style");
      style.id = "drobbek-view-style";
      doc.documentElement.appendChild(style);
    }
    const rules = [
      "." + CL.wrapper + "{display:contents}",
      "." + CL.filtered + "{display:none!important}"
    ];
    for (const [setting, name] of [
      ["hideRanks",CL.rank], ["hideAvatars",CL.avatar],
      ["hideSign",CL.signature], ["hideDetails",CL.details]
    ]){
      if (state.view[setting]) rules.push("." + name + "{display:none!important}");
    }
    style.textContent = rules.join("\n");
  }

  function applyHides(doc, settings){
    const state = getState(doc);
    state.view = {...settings};
    const posts = collectPosts(doc);
    for (const post of posts){
      if (post.classic){
        if (settings.hideRanks) markRank(post);
        if (settings.hideAvatars) markAvatar(post);
        if (settings.hideSign) markSignature(doc,post);
        if (settings.hideDetails) markDetails(doc,post);
      } else {
        if (settings.hideRanks) for (const n of post.profile?.querySelectorAll(".rank, .rank-title") || []) mark(n,CL.rank);
        if (settings.hideAvatars) for (const n of post.profile?.querySelectorAll(".avatar, .avatar-container") || []) mark(n,CL.avatar);
        if (settings.hideSign) mark(post.signature,CL.signature);
        if (settings.hideDetails) for (const n of post.profile?.querySelectorAll("dd, dt, .profile-icons") || []) mark(n,CL.details);
      }
    }
    updateStyles(doc,state);
    return posts.length;
  }

  function myNick(doc){
    // Explicit logged-in identity, not the first author's name.
    for (const link of doc.querySelectorAll(".topnav a[href]")){
      const href = link.getAttribute("href") || "";
      if (!/login\.php\?/i.test(href) || !/(?:[?&])logout(?:=|&|$)/i.test(href)) continue;
      const match = clean(link.textContent).match(/\[\s*([^\]]+?)\s*\]\s*$/);
      if (match) return clean(match[1]);
    }
    return clean(doc.querySelector(".logged-in-username")?.textContent);
  }

  function hasCodeLink(body){
    // Restore legacy semantics: posted URLs in CODE blocks, not profile,
    // signatures, clickable thumbnail images or forum navigation links.
    for (const code of body.querySelectorAll(".code")){
      if (/https?:\/\/[^\s<>]+/i.test(code.textContent || "")) return true;
      if (Array.from(code.querySelectorAll("a[href]")).some(a =>
          /^https?:\/\//i.test(a.getAttribute("href") || "") && !a.querySelector("img"))) return true;
    }
    return false;
  }

  function mentionsNick(text, nick){
    const haystack = norm(String(text || "").replace(/https?:\/\/[^\s<>]+/gi," "));
    const needle = norm(nick);
    if (!needle) return false;
    const word = c => Boolean(c && /[\p{L}\p{N}_]/u.test(c));
    let offset = 0;
    for (;;){
      const index = haystack.indexOf(needle,offset);
      if (index < 0) return false;
      const before = index > 0 ? haystack[index - 1] : "";
      const after = haystack[index + needle.length] || "";
      if ((!word(needle[0]) || !word(before)) &&
          (!word(needle[needle.length - 1]) || !word(after))) return true;
      offset = index + needle.length;
    }
  }

  // An author choice belongs to the current document only. Collect the full
  // list, including currently filtered rows, so any selection can be undone.
  function listAuthors(posts){
    const unique = new Map();
    for (const {author} of posts){
      const key = norm(author);
      if (!key) continue;
      if (!unique.has(key)) unique.set(key,{name:author,count:0});
      unique.get(key).count++;
    }
    return [...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,"cs",{numeric:true}));
  }
  function filterPosts(doc, filter, authorChoice){

    const state = getState(doc);
    const posts = collectPosts(doc);
    if (!FILTERS.has(filter)) return {ok:false,filter:state.activeFilter,error:"Neznámý filtr."};
    if (!posts.length) return {ok:false,filter:state.activeFilter,error:"Na stránce nebyly nalezeny příspěvky."};
    const me = myNick(doc);
    if ((filter === "my" || filter === "myreact") && !me){
      return {ok:false,filter:state.activeFilter,error:"Nepodařilo se zjistit přihlášeného uživatele."};
    }
    // Legacy "all" (including the context menu) is a complete reset.
    // The popup sends an explicit choice when changing only one criterion.
    let choice = authorChoice === undefined ? (filter === "all" ? null : state.author) : authorChoice;
    if (choice !== null) {
      const match = typeof choice?.name === "string" && posts.find(p =>
        p.author && norm(p.author) === norm(choice.name));
      if (!match || !["only","hide"].includes(choice.mode)) {
        return {ok:false,filter:state.activeFilter,error:"Vybraný autor není na této stránce dostupný."};
      }
      choice = {name:match.author, mode:choice.mode};
    }
    const chosen = choice && norm(choice.name);
    let visible = 0;
    for (const post of posts){
      let show = true;
      if (filter === "links" || filter === "nolinks"){
        const linked = hasCodeLink(post.body);
        show = filter === "links" ? linked : !linked;
      } else if (filter === "mods") show = post.isMod;
      else if (filter === "my" || filter === "myreact"){
        show = norm(post.author) === norm(me) ||
          (filter === "myreact" && mentionsNick(global.DrobbekInternalLinks?.originalText(post.body) ?? post.body.textContent, me));
      }
      if (choice && show) {
        const same = norm(post.author) === chosen;
        show = choice.mode === "only" ? same : !same;
      }
      for (const row of post.rows) row.classList.toggle(CL.filtered,!show);
      if (show) visible++;
    }
    state.activeFilter = filter;
    state.author = choice;
    updateStyles(doc,state);
    return {ok:true,filter,visible,total:posts.length};
  }
  function currentFilter(doc){
    const state = getState(doc);
    const posts = collectPosts(doc);
    return {ok:Boolean(posts.length),filter:state.activeFilter,total:posts.length,
      authors:listAuthors(posts),author:state.author ? {...state.author} : null,
      visible:posts.filter(p => !hasClass(p.row,CL.filtered)).length};
  }

  global.DrobbekView = {collectPosts,applyHides,filterPosts,currentFilter,myNick,hasCodeLink,mentionsNick,moderatorRank};
})(globalThis);
