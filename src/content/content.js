function parseCsvDomains(s){
  return (s||"").split(",").map(x=>x.trim()).filter(Boolean);
}
function domainOf(url){
  try { return new URL(url).hostname; } catch { return ""; }
}
function isEnabledForSite(settings, url){
  const host = domainOf(url);
  if (!host) return false;
  const wl = parseCsvDomains(settings.lists.whitelist);
  const bl = parseCsvDomains(settings.lists.blacklist);
  if (bl.some(d=>host===d || host.endsWith("."+d))) return false;
  if (wl.length===0) return true;
  return wl.some(d=>host===d || host.endsWith("."+d));
}

function extractSubforumInfo(doc, urlStr) {
  try {
    const u = new URL(urlStr);
    const id = u.searchParams.get("f") || u.pathname;
    let name = "";

    // phpBB-style forum title (Warforum template uses td.maintitle > a)
    const maintitle = doc.querySelector("td.maintitle a, .maintitle a");
    if (maintitle) name = (maintitle.textContent || "").trim();

    // breadcrumb / navigation fallback (last viewforum link)
    if (!name) {
      const navLinks = Array.from(doc.querySelectorAll("td.nav a[href*='viewforum.php']"));
      const last = navLinks.length ? navLinks[navLinks.length - 1] : null;
      if (last) name = (last.textContent || "").trim();
    }

    // generic headings
    if (!name) {
      const h = doc.querySelector("h1, h2");
      if (h) name = (h.textContent || "").trim();
    }

    // title fallback: keep "XXX - DVD", only strip common suffixes like " - Zobrazit fórum - W.A.R. fórum"
    if (!name) {
      const t = (doc.title || "").trim();
      name = t
        .replace(/\s*-\s*Zobrazit fórum.*$/i, "")
        .replace(/\s*-\s*View forum.*$/i, "")
        .replace(/\s*-\s*W\.A\.R\..*$/i, "")
        .trim();
    }

    return { id: String(id), name, url: u.toString() };
  } catch {
    return null;
  }
}



function isImportantTopic(anchor){
  try {
    const row = anchor.closest("tr") || anchor.closest("li") || anchor.parentElement;
    const txt = (row ? row.textContent : anchor.textContent) || "";
    // Czech label
    if (txt.includes("Důležité")) return true;
    // common phpBB: sticky/announce
    const cls = (row && row.className) ? row.className.toLowerCase() : "";
    if (cls.includes("sticky") || cls.includes("announce") || cls.includes("important")) return true;
    // icons
    const img = row ? row.querySelector("img[alt], img[title]") : null;
    const alt = img ? ((img.getAttribute("alt")||"") + " " + (img.getAttribute("title")||"")) : "";
    if (/důležité|sticky|announce/i.test(alt)) return true;
  } catch(e) {}
  return false;
}

function extractStartValues(doc){
  const starts = new Set();
  const links = Array.from(doc.querySelectorAll('a[href*="viewforum.php"]'));
  for (const a of links){
    try {
      const u = new URL(a.getAttribute("href"), doc.baseURI);
      const s = u.searchParams.get("start");
      if (s !== null && s !== "") {
        const n = Number(s);
        if (!Number.isNaN(n)) starts.add(n);
      }
    } catch(e){}
  }
  return Array.from(starts).sort((a,b)=>a-b);
}


function detectTotalPages(doc){
  const txt = (doc.body ? doc.body.textContent : doc.documentElement.textContent) || "";
  // Czech: "Stránka 1 z 42" / "Stránka 1 z 42"
  let m = txt.match(/Str[aá]nka\s*\d+\s*(?:z|ze)\s*(\d+)/i);
  if (m) return Number(m[1]);
  // English: "Page 1 of 42"
  m = txt.match(/Page\s*\d+\s*of\s*(\d+)/i);
  if (m) return Number(m[1]);
  // fallback: look for "1/42"
  m = txt.match(/\b\d+\s*\/\s*(\d+)\b/);
  if (m) return Number(m[1]);
  return 0;
}


function extractLastStart(doc, baseUrl){
  const sel = [
    'a[rel="last"]',
    'a[title*="Posled"]',
    'a[title*="Last"]',
    '.pagination a:has(.icon-next)', // may not work in querySelector
  ];
  // explicit checks
  const links = Array.from(doc.querySelectorAll('a[href*="start="]'));
  // prioritize rel/last/title
  for (const a of links){
    const rel = (a.getAttribute("rel")||"").toLowerCase();
    const title = (a.getAttribute("title")||"").toLowerCase();
    if (rel.includes("last") || title.includes("posled") || title.includes("last")) {
      try {
        const u = new URL(a.getAttribute("href"), baseUrl || doc.baseURI);
        const s = u.searchParams.get("start");
        if (s !== null) {
          const n = Number(s);
          if (!Number.isNaN(n)) return n;
        }
      } catch(e){}
    }
  }
  // fallback: look for ">>" or "»" or last page number with start param
  let best = 0;
  for (const a of links){
    const t = ((a.textContent||"") + " " + (a.getAttribute("title")||"")).trim();
    if (/>>|»|posled/i.test(t)) {
      try {
        const u = new URL(a.getAttribute("href"), baseUrl || doc.baseURI);
        const s = u.searchParams.get("start");
        if (s !== null) {
          const n = Number(s);
          if (!Number.isNaN(n) && n > best) best = n;
        }
      } catch(e){}
    }
  }
  if (best) return best;
  // fallback: max start among all links in doc
  for (const a of links){
    try {
      const u = new URL(a.getAttribute("href"), baseUrl || doc.baseURI);
      const s = u.searchParams.get("start");
      if (s !== null) {
        const n = Number(s);
        if (!Number.isNaN(n) && n > best) best = n;
      }
    } catch(e){}
  }
  return best;
}



function isPhpBBPage(url){
  return /viewtopic\.php|posting\.php|privmsg\.php|modcp\.php|viewforum\.php/i.test(url);
}
function getTextareas(doc){
  const tas=[...doc.querySelectorAll("textarea")];
  // common phpBB: name="message" or quick reply "input"
  return tas;
}
function insertAtCursor(ta, text){
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? ta.value.length;
  ta.value = ta.value.slice(0,start) + text + ta.value.slice(end);
  const pos = start + text.length;
  ta.focus();
  ta.setSelectionRange(pos,pos);
  ta.dispatchEvent(new Event("input", {bubbles:true}));
}
function ensureResizableTextarea(ta, storageKey){
  ta.style.resize = "both";
  ta.style.overflow = "auto";
  // remember size
  const saved = window.__drobbekSizes?.[storageKey];
  if (saved?.w) ta.style.width = saved.w;
  if (saved?.h) ta.style.height = saved.h;
  let t=null;
  const observer = new ResizeObserver(()=>{
    clearTimeout(t);
    t=setTimeout(()=>{
      window.__drobbekSizes = window.__drobbekSizes || {};
      window.__drobbekSizes[storageKey] = {w: ta.style.width || ta.getBoundingClientRect().width+"px",
                                          h: ta.style.height || ta.getBoundingClientRect().height+"px"};
      browser.storage.local.set({textareaSizes: window.__drobbekSizes});
    }, 400);
  });
  observer.observe(ta);
}
function createLivePreview(ta){
  const wrap = document.createElement("div");
  wrap.className="dbb-preview-wrap";
  const head = document.createElement("div");
  head.className = "dbb-preview-head";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dbb-preview-btn";
  btn.dataset.act = "toggle";
  btn.textContent = "Náhled";
  const status = document.createElement("span");
  status.className = "dbb-preview-status";
  const box = document.createElement("div");
  box.className = "dbb-preview";
  box.style.display = "none";
  head.append(btn,status);
  wrap.append(head,box);
  function render(){
    box.replaceChildren(DrobbekPreview.render(document, ta.value || ""));
    status.textContent = "Aktualizováno";
    setTimeout(()=>status.textContent="", 600);
  }
  btn.addEventListener("click", ()=>{
    const on = box.style.display==="none";
    box.style.display = on ? "block":"none";
    if (on) render();
  });
  ta.addEventListener("input", ()=>{
    if (box.style.display!=="none") render();
  });
  ta.insertAdjacentElement("afterend", wrap);
}
function addQuickSmilesAndTags(ta, post){
  // smiles
  const smiles = document.createElement("div");
  smiles.className="dbb-smiles";
  for (const [code, file] of DrobbekBB.SMILES) {
    const a=document.createElement("a");
    a.href="javascript:void(0)";
    a.title=code;
    a.addEventListener("click", ()=>insertAtCursor(ta, " "+code+" "));
    const img=document.createElement("img");
    img.src = DrobbekBB.SMILES_URL_BASE + file;
    img.alt = code;
    a.appendChild(img);
    smiles.appendChild(a);
  }
  // bbtags
  const tags=[["B","[b]","[/b]"],["i","[i]","[/i]"],["u","[u]","[/u]"],["Quote","[quote]","[/quote]"],["Code","[code]","[/code]"],["List","[list]\n[*]","[/list]"],["Img","[img]","[/img]"],["Url","[url]","[/url]"],["Hide","[hide]","[/hide]"],["Spoiler","[spoiler]","[/spoiler]"]];
  const tagbar=document.createElement("div");
  tagbar.className="dbb-tags";
  for (const [lbl, open, close] of tags) {
    const b=document.createElement("button");
    b.type="button";
    b.textContent=lbl;
    b.addEventListener("click", ()=>{
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      if (start !== end) {
        const sel = ta.value.slice(start,end);
        const rep = open + sel + close;
        ta.value = ta.value.slice(0,start)+rep+ta.value.slice(end);
        ta.focus(); ta.setSelectionRange(start+open.length+sel.length+close.length, start+open.length+sel.length+close.length);
        ta.dispatchEvent(new Event("input", {bubbles:true}));
      } else {
        insertAtCursor(ta, open+close);
        const pos = (ta.selectionStart ?? 0) - close.length;
        ta.setSelectionRange(pos,pos);
      }
    });
    tagbar.appendChild(b);
  }
  if(post.quickMsgBBtags) ta.parentElement?.insertBefore(tagbar, ta);
  if(post.quickMsgSmiles) ta.parentElement?.insertBefore(smiles, ta);
}
function internalCheckBB(ta){
  return DrobbekBB.checkTags(ta?.value || "");
}

// Live BBCode syntax highlighting for the editor. The actual textarea remains
// the editable control; a transparent mirror behind it only paints invalid tags.
function editorLineStarts(text){
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}
function editorLineIndex(starts, offset){
  let low = 0, high = starts.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (starts[mid] <= offset) low = mid;
    else high = mid;
  }
  return low;
}
function createBBCodeHighlighter(ta, {check = true, lineNumbers = true} = {}){
  if (!ta || ta.dataset.drobbekBbcheckReady === "1" || !ta.parentNode) return;

  const parent = ta.parentNode;
  // Capture the editor's original computed typography before wrapping it, so
  // any forum CSS using a direct-child selector cannot skew the mirror layer.
  const initialComputed = getComputedStyle(ta);
  const baseStyles = {
    color: initialComputed.color,
    backgroundColor: initialComputed.backgroundColor,
    backgroundImage: initialComputed.backgroundImage,
    backgroundRepeat: initialComputed.backgroundRepeat,
    backgroundPosition: initialComputed.backgroundPosition,
    backgroundSize: initialComputed.backgroundSize,
    padding: initialComputed.padding,
    paddingLeft: initialComputed.paddingLeft,
    fontFamily: initialComputed.fontFamily,
    fontSize: initialComputed.fontSize,
    fontWeight: initialComputed.fontWeight,
    fontStyle: initialComputed.fontStyle,
    fontVariant: initialComputed.fontVariant,
    fontStretch: initialComputed.fontStretch,
    fontKerning: initialComputed.fontKerning,
    fontFeatureSettings: initialComputed.fontFeatureSettings,
    fontVariationSettings: initialComputed.fontVariationSettings,
    lineHeight: initialComputed.lineHeight,
    letterSpacing: initialComputed.letterSpacing,
    wordSpacing: initialComputed.wordSpacing,
    textIndent: initialComputed.textIndent,
    textTransform: initialComputed.textTransform,
    textAlign: initialComputed.textAlign,
    direction: initialComputed.direction,
    tabSize: initialComputed.tabSize,
    wordBreak: initialComputed.wordBreak,
    textRendering: initialComputed.textRendering,
    unicodeBidi: initialComputed.unicodeBidi
  };
  const wrapper = document.createElement("div");
  wrapper.className = "dbb-bbcheck-wrap";
  wrapper.style.position = "relative";
  wrapper.style.display = "block";
  wrapper.style.minWidth = "0";

  parent.insertBefore(wrapper, ta);
  wrapper.appendChild(ta);

  const layer = document.createElement("div");
  layer.className = "dbb-bbcheck-layer";
  layer.setAttribute("aria-hidden", "true");
  wrapper.insertBefore(layer, ta);

  // The gutter occupies padding inside the textarea, never an extra table cell.
  // Its width is stable for ordinary posts so writing does not shift the layout.
  let gutter = null;
  let gutterWidth = 0;
  if (lineNumbers) {
    gutter = document.createElement("div");
    gutter.className = "dbb-editor-gutter";
    gutter.setAttribute("aria-hidden", "true");
    wrapper.appendChild(gutter);
    ta.style.boxSizing = "border-box";
    gutter.style.backgroundColor = baseStyles.backgroundColor === "rgba(0, 0, 0, 0)"
      ? "Canvas" : baseStyles.backgroundColor;
    gutter.style.color = baseStyles.color;
    gutter.style.fontFamily = baseStyles.fontFamily;
    gutter.style.fontSize = baseStyles.fontSize;
    gutter.style.fontWeight = baseStyles.fontWeight;
    gutter.style.fontStyle = baseStyles.fontStyle;
    gutter.style.fontVariantNumeric = "tabular-nums";
  }

  const status = document.createElement("div");
  status.className = "dbb-bbcheck-status";
  status.setAttribute("aria-label", "Přehled chyb BBCode");
  wrapper.insertAdjacentElement("afterend", status);

  const originalInline = {
    color: ta.style.color,
    backgroundColor: ta.style.backgroundColor,
    backgroundImage: ta.style.backgroundImage,
    position: ta.style.position,
    zIndex: ta.style.zIndex,
    caretColor: ta.style.caretColor
  };
  const baseTextColor = baseStyles.color;
  const baseBackgroundColor = baseStyles.backgroundColor;
  const baseBackgroundImage = baseStyles.backgroundImage;

  ta.classList.add("dbb-bbcheck-textarea");
  ta.style.position = "relative";
  ta.style.zIndex = "2";
  ta.dataset.drobbekBbcheckReady = "1";

  let lastText = null;
  let timer = 0;
  let scrollFrame = 0;
  let lineStarts = [0];
  let invalidLines = new Set();
  let textNodes = [];
  let activeRanges = [];

  function updateGutterWidth(){
    if (!gutter) return;
    const digits = Math.max(4, String(lineStarts.length).length);
    const width = Math.max(36, Math.ceil((parseFloat(baseStyles.fontSize) || 13) * .68 * digits + 10));
    if (width !== gutterWidth) {
      gutterWidth = width;
      ta.style.paddingLeft = `calc(${baseStyles.paddingLeft} + ${width}px)`;
    }
  }

  function copyMetrics(){
    const taRect = ta.getBoundingClientRect();
    const wrapRect = wrapper.getBoundingClientRect();

    layer.style.left = `${taRect.left - wrapRect.left + ta.clientLeft}px`;
    layer.style.top = `${taRect.top - wrapRect.top + ta.clientTop}px`;
    layer.style.width = `${ta.clientWidth}px`;
    layer.style.height = `${ta.clientHeight}px`;
    layer.style.boxSizing = "border-box";
    layer.style.margin = "0";
    layer.style.padding = baseStyles.padding;
    if (gutter) {
      layer.style.paddingLeft = ta.style.paddingLeft;
      gutter.style.left = layer.style.left;
      gutter.style.top = layer.style.top;
      gutter.style.width = `${gutterWidth}px`;
      gutter.style.height = layer.style.height;
    }
    layer.style.fontFamily = baseStyles.fontFamily;
    layer.style.fontSize = baseStyles.fontSize;
    layer.style.fontWeight = baseStyles.fontWeight;
    layer.style.fontStyle = baseStyles.fontStyle;
    layer.style.fontVariant = baseStyles.fontVariant;
    layer.style.fontStretch = baseStyles.fontStretch;
    layer.style.fontKerning = baseStyles.fontKerning;
    layer.style.fontFeatureSettings = baseStyles.fontFeatureSettings;
    layer.style.fontVariationSettings = baseStyles.fontVariationSettings;
    layer.style.lineHeight = baseStyles.lineHeight;
    layer.style.letterSpacing = baseStyles.letterSpacing;
    layer.style.wordSpacing = baseStyles.wordSpacing;
    layer.style.textIndent = baseStyles.textIndent;
    layer.style.textTransform = baseStyles.textTransform;
    layer.style.textAlign = baseStyles.textAlign;
    layer.style.direction = baseStyles.direction;
    layer.style.tabSize = baseStyles.tabSize;
    layer.style.color = baseTextColor;
    layer.style.backgroundColor = baseBackgroundColor;
    layer.style.backgroundImage = baseBackgroundImage;
    layer.style.backgroundRepeat = baseStyles.backgroundRepeat;
    layer.style.backgroundPosition = baseStyles.backgroundPosition;
    layer.style.backgroundSize = baseStyles.backgroundSize;
    layer.style.whiteSpace = ta.wrap === "off" ? "pre" : "pre-wrap";
    layer.style.overflowWrap = ta.wrap === "off" ? "normal" : "break-word";
    layer.style.wordBreak = baseStyles.wordBreak;
    layer.style.textRendering = baseStyles.textRendering;
    layer.style.unicodeBidi = baseStyles.unicodeBidi;
  }

  function renderLayer(text, ranges){
    layer.replaceChildren();
    let cursor = 0;
    for (const range of ranges){
      const start = Math.max(cursor, Math.min(text.length, range.start));
      const end = Math.max(start, Math.min(text.length, range.end));
      if (start > cursor) layer.appendChild(document.createTextNode(text.slice(cursor, start)));
      if (end > start){
        const mark = document.createElement("span");
        mark.className = "dbb-bbcheck-error";
        mark.title = range.message || "Možná chyba BBCode";
        mark.textContent = text.slice(start, end);
        layer.appendChild(mark);
      }
      cursor = end;
    }
    if (cursor < text.length) layer.appendChild(document.createTextNode(text.slice(cursor)));
    // Preserve the final empty visual line when the textarea ends with newline.
    if (!text || text.endsWith("\n")) layer.appendChild(document.createTextNode("\u200b"));

    // Index text nodes once per edit; ranges can locate a logical line even
    // when it follows a wrapped paragraph or spans highlighted BBCode nodes.
    textNodes = [];
    let offset = 0;
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.length) continue;
      textNodes.push({node, start:offset, end:offset + node.length});
      offset += node.length;
    }
  }

  function setNativeTextVisible(visible){
    if (visible){
      ta.style.color = originalInline.color;
      ta.style.backgroundColor = originalInline.backgroundColor;
      ta.style.backgroundImage = originalInline.backgroundImage;
      ta.style.position = originalInline.position;
      ta.style.zIndex = originalInline.zIndex;
      ta.style.caretColor = originalInline.caretColor;
      ta.classList.remove("dbb-bbcheck-active");
      layer.style.display = gutter ? "block" : "none";
      layer.style.visibility = "hidden";
    } else {
      ta.style.color = "transparent";
      ta.style.backgroundColor = "transparent";
      ta.style.backgroundImage = "none";
      ta.style.position = "relative";
      ta.style.zIndex = "2";
      ta.style.caretColor = baseTextColor || "#222";
      ta.classList.add("dbb-bbcheck-active");
      layer.style.display = "block";
      layer.style.visibility = "visible";
    }
  }

  function rectAt(offset){
    if (!textNodes.length) return null;
    let low = 0, high = textNodes.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (textNodes[mid].start <= offset) low = mid;
      else high = mid;
    }
    const entry = textNodes[low];
    const pos = Math.min(entry.node.length, Math.max(0, offset - entry.start));
    const range = document.createRange();
    range.setStart(entry.node, pos);
    range.setEnd(entry.node, Math.min(entry.node.length, pos + 1));
    return range.getClientRects()[0] || range.getBoundingClientRect();
  }

  function paintGutter(){
    if (!gutter) return;
    gutter.replaceChildren();
    if (!ta.clientHeight || !ta.clientWidth || !textNodes.length) return;
    const viewport = layer.getBoundingClientRect();
    const height = ta.clientHeight;
    // Search only the visible logical lines; long wrapped lines can have
    // many visual rows but are numbered exactly once, at their beginning.
    let low = 0, high = lineStarts.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      const rect = rectAt(lineStarts[mid]);
      if (rect && rect.bottom <= viewport.top) low = mid + 1;
      else high = mid;
    }
    const fragment = document.createDocumentFragment();
    for (let i = low; i < lineStarts.length; i++) {
      const rect = rectAt(lineStarts[i]);
      if (!rect || rect.top >= viewport.top + height) break;
      const label = document.createElement("span");
      label.className = "dbb-editor-line" + (invalidLines.has(i) ? " dbb-editor-line-error" : "");
      label.textContent = String(i + 1);
      label.dataset.line = String(i + 1);
      label.style.top = `${rect.top - viewport.top}px`;
      label.style.height = `${rect.height}px`;
      label.style.lineHeight = `${rect.height}px`;
      fragment.appendChild(label);
    }
    gutter.appendChild(fragment);
  }

  function syncScroll(){
    layer.scrollTop = ta.scrollTop;
    layer.scrollLeft = ta.scrollLeft;
    paintGutter();
  }
  function queueScroll(){
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; syncScroll(); });
  }

  function jumpToRange(target){
    // Avoid selecting an outdated position if a forum button changed text.
    if (ta.value !== lastText) {
      update();
      return;
    }
    syncScroll();
    const rect = rectAt(target.start);
    const viewport = layer.getBoundingClientRect();
    const scrollY = rect ? ta.scrollTop + rect.top - viewport.top - ta.clientHeight / 2 : ta.scrollTop;
    const scrollX = rect && ta.wrap === "off"
      ? ta.scrollLeft + rect.left - viewport.left - ta.clientWidth / 2
      : ta.scrollLeft;
    ta.focus({preventScroll:true});
    ta.setSelectionRange(target.start, target.end);
    ta.scrollTop = Math.max(0, scrollY);
    if (ta.wrap === "off") ta.scrollLeft = Math.max(0, scrollX);
    ta.scrollIntoView({block:"nearest", inline:"nearest"});
    syncScroll();
  }

  function renderStatus(analysis){
    const wasOpen = status.querySelector("details")?.open || false;
    status.replaceChildren();
    if (!analysis.errors.length) {
      status.style.display = "none";
      return;
    }
    const count = analysis.errors.length;
    const countText = count === 1 ? "1 možná chyba" : (count < 5 ? `${count} možné chyby` : `${count} možných chyb`);
    const caption = document.createElement("div");
    caption.setAttribute("role", "status");
    caption.textContent = `Drobbek: ${countText} BBCode. Kliknutím na řádek přejdete k označenému tagu.`;
    status.appendChild(caption);
    const details = document.createElement("details");
    const more = document.createElement("summary");
    if (activeRanges.length > 3) {
      more.textContent = `Další označené tagy (${activeRanges.length - 3})`;
      details.appendChild(more);
      details.open = wasOpen;
    }
    activeRanges.forEach((range, i) => {
      const item = document.createElement("div");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dbb-bbcheck-jump";
      button.textContent = `Řádek ${editorLineIndex(lineStarts, range.start) + 1}`;
      button.title = "Přejít k chybnému tagu";
      button.addEventListener("click", () => jumpToRange(range));
      item.append(button, document.createTextNode(": " + range.message));
      (i < 3 ? status : details).appendChild(item);
    });
    if (activeRanges.length > 3) status.appendChild(details);
    status.style.display = "block";
  }

  function update(){
    const text = ta.value || "";
    const analysis = check ? DrobbekBB.analyzeTags(text) : {errors:[], ranges:[]};
    lineStarts = editorLineStarts(text);
    activeRanges = analysis.ranges;
    invalidLines = new Set();
    for (const range of activeRanges) {
      const first = editorLineIndex(lineStarts, range.start);
      const last = editorLineIndex(lineStarts, Math.max(range.start, range.end - 1));
      for (let i = first; i <= last; i++) invalidLines.add(i);
    }
    updateGutterWidth();
    copyMetrics();

    if (analysis.errors.length || gutter) renderLayer(text, activeRanges);
    else { layer.replaceChildren(); textNodes = []; }
    setNativeTextVisible(!analysis.errors.length);
    lastText = text;
    renderStatus(analysis);
    syncScroll();
  }

  function refreshIfChanged(){
    if (ta.value !== lastText) update();
    else syncScroll();
  }

  function scheduleUpdate(){
    if (timer) return;
    // Update on the next frame rather than displaying stale mirror text for
    // a prolonged debounce period. The native textarea remains editable.
    timer = requestAnimationFrame(() => {
      timer = 0;
      refreshIfChanged();
    });
  }

  ta.addEventListener("input", scheduleUpdate);
  ta.addEventListener("change", scheduleUpdate);
  ta.addEventListener("scroll", queueScroll, {passive:true});
  ta.addEventListener("focus", scheduleUpdate);
  ta.addEventListener("blur", refreshIfChanged);
  // Some phpBB toolbar handlers assign .value without emitting input.
  ta.form?.addEventListener("click", scheduleUpdate);
  ta.form?.addEventListener("reset", () => setTimeout(scheduleUpdate, 0));

  const resizeObserver = new ResizeObserver(() => {
    copyMetrics();
    syncScroll();
  });
  resizeObserver.observe(ta);
  window.addEventListener("resize", () => {
    copyMetrics();
    queueScroll();
  }, {passive:true});
  document.fonts?.ready.then(() => { copyMetrics(); queueScroll(); });

  update();
  if (typeof DrobbekEditor !== "undefined") {
    DrobbekEditor.setNavigator(ta, (start,end) => {
      if (ta.value !== lastText) update();
      if (!textNodes.length || !rectAt(start)) return false;
      jumpToRange({start,end});
      return true;
    });
  }
}

function applyViewHides(settings){
  if (!/viewtopic\.php/i.test(location.href)) return;
  return DrobbekView.applyHides(document, settings.view);
}

let authorNotice = null;
function updateAuthorNotice(current){
  if (!current.author) {
    authorNotice?.remove();
    authorNotice = null;
    return;
  }
  if (!authorNotice?.isConnected){
    const first = DrobbekView.collectPosts(document)[0];
    const anchor = first?.classic ? first.row.closest("table.forumline") : first?.row;
    if (!anchor?.parentNode) return;
    authorNotice = document.createElement("div");
    authorNotice.className = "dbb-author-notice";
    const label = document.createElement("span");
    label.setAttribute("role","status");
    authorNotice.appendChild(label);
    for(const [text,resetAll] of [["Zrušit filtr autora",false],["Zobrazit vše",true]]){
      const button = document.createElement("button");
      button.type="button";
      button.textContent=text;
      button.addEventListener("click",()=>{
        const result = applyFilter(resetAll ? "all" : DrobbekView.currentFilter(document).filter,null);
        if (!result.ok) window.alert(result.error);
      });
      authorNotice.appendChild(button);
    }
    anchor.parentNode.insertBefore(authorNotice,anchor);
  }
  const action = current.author.mode === "only" ? "Pouze příspěvky od" : "Skryté příspěvky od";
  authorNotice.firstChild.textContent = action + " " + current.author.name +
    " · Zobrazeno " + current.visible + " z " + current.total;
  authorNotice.lastChild.hidden = current.filter === "all";
}
function applyFilter(filter,authorChoice){
  if (!/viewtopic\.php/i.test(location.href)) {
    return {ok:false,filter:"all",error:"Filtr je k dispozici pouze v tématu."};
  }
  const result = DrobbekView.filterPosts(document, filter,authorChoice);
  const current = DrobbekView.currentFilter(document);
  if (result.ok) updateAuthorNotice(current);
  return {...current,...result};
}

function makeClickableNicks(){
  if (!/viewtopic\.php/i.test(location.href)) return;
  const ta = document.querySelector("textarea[name=message], textarea[name=input], textarea") || null;
  if (!ta) return;
  const nicks=[...document.querySelectorAll(".username, .postauthor, .name")];
  for (const n of nicks){
    if (n.dataset.drobbekNickDone) continue;
    n.dataset.drobbekNickDone="1";
    n.style.cursor="pointer";
    n.title="Kliknutím vložíš nick do odpovědi";
    n.addEventListener("click", ()=>{
      insertAtCursor(ta, n.textContent.trim()+" ");
    });
  }
}

async function harvestFromUrlWAR(urlStr, harvestId){
  const url = new URL(urlStr);
  if (!/viewforum\.php/i.test(url.pathname+url.search) || !url.hostname.toLowerCase().includes("warforum")) {
    return {ok:false, error:"Pouze Warforum viewforum.php"};
  }

  const topics = [];
  const seenTopics = new Set();

  function sendProgress(pageNow, totalPages){
    try {
      if (!harvestId) return;
      browser.runtime.sendMessage({type:"harvestProgress", harvestId, page: pageNow, total: totalPages});
    } catch(e) {}
  }


  url.searchParams.delete("start");
  const baseUrl = url.toString();

  let firstDoc = null;

  async function fetchDoc(u){
    const resp = await fetch(u, {credentials:"include"});
    if (!resp.ok) throw new Error("HTTP " + resp.status);

    // Decode robustly (Warforum pages may be served as windows-1250 / iso-8859-2)
    const buf = await resp.arrayBuffer();
    let charset = "utf-8";
    try {
      const ct = resp.headers.get("content-type") || "";
      const m = ct.match(/charset=([^;]+)/i);
      if (m) charset = m[1].trim().toLowerCase();
    } catch(e) {}

    // If charset not declared or looks suspicious, try sniff from meta charset
    if (!charset || charset === "utf-8") {
      try {
        const headLatin1 = new TextDecoder("latin1").decode(buf.slice(0, 4096));
        const mm = headLatin1.match(/charset\s*=\s*["']?([a-z0-9_\-]+)["']?/i) ||
                   headLatin1.match(/<meta[^>]+charset=["']?([a-z0-9_\-]+)["']?/i);
        if (mm) charset = mm[1].trim().toLowerCase();
      } catch(e) {}
    }

    // Normalize common aliases
    const alias = {
      "windows-1250": "windows-1250",
      "win-1250": "windows-1250",
      "cp1250": "windows-1250",
      "iso-8859-2": "iso-8859-2",
      "latin2": "iso-8859-2",
      "utf8": "utf-8"
    };
    charset = alias[charset] || charset;

    let html;
    try {
      html = new TextDecoder(charset).decode(buf);
    } catch(e) {
      // final fallback for Czech pages
      html = new TextDecoder("windows-1250").decode(buf);
    }

    return new DOMParser().parseFromString(html, "text/html");
  }

  function collectFrom(doc){
    const els = [...doc.getElementsByClassName("topictitle")];
    for (const el of els){
      if (el.tagName?.toUpperCase() !== "A" || !el.href) continue;
      if (isImportantTopic(el)) continue;
      const ttl = (el.textContent||"").trim();
      const href = el.href.replace(/&sid=.+$/, "");
      // key by topic id if present
      const m = href.match(/[?&]t=(\d+)/);
      const key = m ? ("t="+m[1]) : (ttl + "||" + href);
      if (seenTopics.has(key)) continue;
      seenTopics.add(key);
      // Extract topic id (phpBB: ?t=12345) if present
      let topicId = null;
      try {
        const mm = String(href || "").match(/[?&]t=(\d+)/);
        if (mm) topicId = Number(mm[1]);
      } catch (e) {}

      // Best-effort: extract author and last-post info from the topic row
      let author = "";
      let lastPost = "";
      try {
        const row = el.closest("li.row, tr, .row, .topicrow") || el.parentElement;
        if (row) {
          const aEl = row.querySelector(".author a.username, .author a.username-coloured, dd.author a.username, dd.author a.username-coloured, .responsive-hide a.username, .responsive-hide a.username-coloured, a.username, a.username-coloured");
          author = (aEl?.textContent || "").trim();
          const lp = row.querySelector("dd.lastpost, .lastpost, .lastpost a, .lastpost time, dd.lastpost time, .lastpost span");
          lastPost = (lp?.textContent || "").trim();
        }
      } catch(e) {}

      topics.push({title: ttl, href, topicId, author, lastPost});
    }
  }

  let doc;
  try {
    doc = await fetchDoc(baseUrl);
    firstDoc = doc;
  } catch (e) {
    return {ok:false, error:"Načítání selhalo: "+e+" ("+baseUrl+")"};
  }

  collectFrom(doc);

  // Determine step (start increment)
  const starts = extractStartValues(doc);
  let step = 0;
  if (starts.length >= 2) step = starts[1] - starts[0];
  if (!step || step < 1) {
    // Warforum reports 45 topics per page; fallback to count of NORMAL topics row anchors on page
    const perPage = [...doc.getElementsByClassName("topictitle")].filter(a=>a.tagName?.toUpperCase()==="A" && !isImportantTopic(a)).length || 45;
    step = perPage;
  }

  // Determine lastStart robustly
  const lastStart = extractLastStart(doc, baseUrl);
  let totalPages = 0;
  if (lastStart && step) totalPages = Math.floor(lastStart/step) + 1;
  if (!totalPages) {
    totalPages = detectTotalPages(doc);
  }
  if (!totalPages) {
    // last fallback: use max start found in doc even if pagination truncated
    const maxStart = starts.length ? starts[starts.length-1] : 0;
    if (maxStart && step) totalPages = Math.floor(maxStart/step) + 1;
  }
  if (!totalPages) totalPages = 200;

  const errors = [];
  // progress: první stránka už načtena
  sendProgress(1, totalPages);
  for (let page = 1; page < totalPages; page++){
    const s = page * step;
    const pageUrl = baseUrl + (baseUrl.includes("?") ? "&" : "?") + "start=" + s;
    // progress: stránka (page+1)
    sendProgress(page + 1, totalPages);
    let d;
    try { d = await fetchDoc(pageUrl); }
    catch(e) { errors.push(String(e) + " @ " + pageUrl); continue; }
    collectFrom(d);
  }

  const subforum = firstDoc ? extractSubforumInfo(firstDoc, url.toString()) : extractSubforumInfo(document, url.toString());
  sendProgress(totalPages, totalPages);
  return {ok:true, topics, subforum, errors, meta:{step,totalPages,lastStart}};
}

async function harvestTopicsWAR(){
  const url = new URL(location.href);
  if (!/viewforum\.php/i.test(url.pathname+url.search)) {
    alert("Tato funkce funguje na stránce výpisu topiců (viewforum.php).");
    return;
  }
  // fetch all pages by following pagination "next"
  const seen = new Set();
  const topics = [];
  let pageUrl = url.toString();
  for (let iter=0; iter<50; iter++){
    if (seen.has(pageUrl)) break;
    seen.add(pageUrl);
    let html;
    try {
      const resp = await fetch(pageUrl, {credentials:"include"});
      if (!resp.ok) throw new Error('HTTP '+resp.status);
      html = await resp.text();
    } catch (e) {
      alert('Drobbek: Nepodařilo se načíst další stránku seznamu topiců.\n\nURL: '+pageUrl+'\nChyba: '+e);
      break;
    }

    const doc = new DOMParser().parseFromString(html, "text/html");
    const els = [...doc.getElementsByClassName("topictitle")];
    for (const el of els){
      if (el.tagName?.toUpperCase()==="A" && el.href) {
        const ttl = (el.textContent||"").trim();
        const href = el.href.replace(/&sid=.+$/, "");
        topics.push({title: ttl, href});
      }
    }
    let next = null;
    const relNext = doc.querySelector('a[rel="next"]');
    if (relNext && relNext.href) next = relNext.href;
    if (!next) {
      const cand = doc.querySelector('.pagination .next a, a.pagination-next, a.next, a[title*="Next"], a[title*="Další"], a[title*="dalsi"]');
      if (cand && cand.href) next = cand.href;
    }
    if (!next) {
      const containers = Array.from(doc.querySelectorAll('.nav, .pagination, .pager'));
      for (const c of containers) {
        const as = Array.from(c.querySelectorAll('a[href]'));
        if (!as.length) continue;
        const last = as[as.length-1];
        const t = (last.textContent||"").trim();
        if (t && !/^\d+$/.test(t)) { next = last.href; break; }
      }
    }
    if (!next) break;
    try { pageUrl = new URL(next, pageUrl).toString(); } catch { pageUrl = next; }
  }
  // format BBCode list
  const header = "[size=20][color=#FFBB00]A[/color][/size]";
  // group by first letter
  const map = {};
  for (const t of topics){
    const l=(t.title[0]||"#").toUpperCase();
    (map[l]=map[l]||[]).push(t);
  }
  const letters = Object.keys(map).sort();
  let out="";
  for (const l of letters){
    out += `[size=20][color=#FFBB00]${l}[/color][/size]\n[list]\n`;
    for (const t of map[l]){
      out += `[*][url=${t.href}]${t.title}[/url]\n`;
    }
    out += "[/list]\n\n";
  }
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(out);
      copied = true;
    }
  } catch (e) {}
  if (!copied) {
    try {
      const res = await browser.runtime.sendMessage({type:'copyToClipboard', text: out});
      copied = !!(res && res.ok);
    } catch (e) {}
  }
  if (copied) alert('Seznam topiců je zkopírován do schránky.');
  else {
    alert('Nepodařilo se zkopírovat do schránky. Seznam se otevře v novém panelu.');
    try { await browser.runtime.sendMessage({type:'openTextTab', title:'Drobbek – seznam topiců', text: out}); } catch (e) {}
  }
}

function injectStyles(){
  if (document.getElementById("drobbek-base-style")) return;
  const s=document.createElement("style");
  s.id="drobbek-base-style";
  s.textContent = `
.dbb-author-notice{display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:100%;margin:5px 0;padding:6px 9px;border-left:3px solid #efb850;background:#353535;color:#eee;font:12px/1.5 sans-serif;box-sizing:border-box}
.dbb-author-notice span{flex:1 1 160px;overflow-wrap:anywhere;unicode-bidi:plaintext}
.dbb-author-notice button{background:#494949;color:#fff;border:1px solid #888;border-radius:4px;padding:3px 7px;font:inherit;cursor:pointer}
.dbb-author-notice button[hidden]{display:none!important}
.dbb-author-notice button:hover{background:#646464}
.dbb-fold-box{display:flow-root;max-width:100%;min-width:0}
.dbb-fold-toggle{display:block;margin:4px auto;padding:3px 10px;color:#ffdd96;background:#383838;border:1px solid #777;border-radius:4px;cursor:pointer;font:12px/1.5 sans-serif}
.dbb-fold-toggle:hover{background:#505050}
.dbb-fold-toggle[hidden]{display:none!important}
.dbb-preview details{padding:5px;border:1px solid #777}
.dbb-preview summary{cursor:pointer;color:#ffdd96}
.dbb-smiles{display:flex; flex-wrap:wrap; gap:4px; margin:6px 0}
.dbb-smiles img{width:16px;height:16px}
.dbb-tags{display:flex; flex-wrap:wrap; gap:6px; margin:6px 0}
.dbb-tags button{padding:2px 6px}
.dbb-preview-wrap{border:1px solid #ddd; padding:6px; margin:8px 0; border-radius:6px}
.dbb-preview{padding-top:6px}
.dbb-quote{border-left:3px solid #ccc; margin:6px 0; padding:6px}
.dbb-qwho{font-size:12px; opacity:.7; margin-bottom:4px}
.dbb-quote-tools{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;margin:0 0 4px;padding:2px 0}
.dbb-quote-tools button,.dbb-quote-panel button,.dbb-quote-float button,.dbb-quote-jump{color:#e5e5e5;background:#484848;border:1px solid #777;border-radius:4px;padding:3px 7px;font:12px/1.35 sans-serif;cursor:pointer}
.dbb-quote-tools button:disabled,.dbb-quote-panel button:disabled,.dbb-quote-float button:disabled{opacity:.55;cursor:default}
.dbb-quote-tools button:hover:not(:disabled),.dbb-quote-panel button:hover:not(:disabled),.dbb-quote-float button:hover:not(:disabled),.dbb-quote-jump:hover{background:#626262}
.dbb-quote-panel{box-sizing:border-box;max-width:100%;margin:5px 0;padding:7px;border:1px solid #646464;border-radius:4px;background:#353535;color:#dedede;font:12px/1.45 sans-serif}
.dbb-quote-panel ol{margin:4px 0 6px;padding-left:23px}
.dbb-quote-panel li{padding:3px 0;overflow-wrap:anywhere}
.dbb-quote-panel li button{margin-left:7px}
.dbb-quote-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.dbb-quote-status{overflow-wrap:anywhere}
.dbb-quote-error{color:#ffabab!important}
.dbb-quote-float{display:flex;gap:4px;position:fixed;z-index:2147483000;max-width:calc(100vw - 16px);padding:4px;background:#333;border:1px solid #999;border-radius:5px;box-shadow:0 2px 8px #0007}
.dbb-quote-jump{position:fixed;z-index:2147482900;bottom:15px;right:15px;box-shadow:0 2px 8px #0007}
.dbb-quote-flash{position:fixed;z-index:2147482950;bottom:51px;right:15px;max-width:min(360px,calc(100vw - 30px));padding:7px 10px;color:#ddd;background:#333;border:1px solid #777;border-radius:4px;font:12px/1.4 sans-serif;overflow-wrap:anywhere;pointer-events:none}
.dbb-quote-panel[hidden],.dbb-quote-panel [hidden],.dbb-quote-float[hidden],.dbb-quote-jump[hidden],.dbb-quote-flash[hidden]{display:none!important}
.dbb-imgcode-controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 6px 0}
.dbb-imgcode-button{display:inline-block;margin:0;padding:3px 8px;border:1px solid #8a9aaa;border-radius:3px;background:#34495e;color:#fff;font:12px/1.3 sans-serif;cursor:pointer}
.dbb-imgcode-button:hover{background:#45627e}
.dbb-imgcode-remove-button{border-color:#a65a5a;background:#713b3b}
.dbb-imgcode-remove-button:hover{background:#914747}
.dbb-imgcode-overlay{position:fixed; inset:0; z-index:2147483647; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; background:rgba(0,0,0,.72); color:#eee; font:14px/1.4 sans-serif}
.dbb-imgcode-dialog{display:flex; flex-direction:column; width:min(720px, calc(100vw - 32px)); max-height:min(82vh, 760px); overflow:hidden; border:1px solid #66717c; border-radius:7px; background:#20262c; color:#eee; box-shadow:0 12px 40px rgba(0,0,0,.55)}
.dbb-imgcode-header{display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; border-bottom:1px solid #414a53}
.dbb-imgcode-header h2{margin:0; color:#fff; font-size:17px}
.dbb-imgcode-close{border:0; background:transparent; color:#ddd; font-size:25px; line-height:1; cursor:pointer}
.dbb-imgcode-intro{margin:0; padding:10px 16px; color:#d5dbe0}
.dbb-imgcode-list{overflow:auto; min-height:80px; padding:4px 16px}
.dbb-imgcode-item{display:flex; align-items:flex-start; gap:10px; padding:8px 4px; border-bottom:1px solid #384149; cursor:pointer}
.dbb-imgcode-item input{margin-top:3px}
.dbb-imgcode-details{display:flex; flex-direction:column; min-width:0; gap:2px}
.dbb-imgcode-item-title{font-weight:600; color:#fff}
.dbb-imgcode-item a{color:#9bc8f0; overflow-wrap:anywhere; text-decoration:none}
.dbb-imgcode-item a:hover{text-decoration:underline}
.dbb-imgcode-item-source{color:#aeb8c1;font-size:11px;overflow-wrap:anywhere}
.dbb-imgcode-tools{display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:10px 16px; border-top:1px solid #414a53}
.dbb-imgcode-tools button,.dbb-imgcode-footer button{padding:6px 10px; border:1px solid #687681; border-radius:4px; background:#303a43; color:#f2f4f6; cursor:pointer}
.dbb-imgcode-count{margin-left:auto; color:#cbd2d8}
.dbb-imgcode-footer{display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:12px 16px; border-top:1px solid #414a53}
.dbb-imgcode-note{margin-right:auto; color:#cbd2d8; font-size:12px}
.dbb-imgcode-status{width:100%; color:#f0c674; font-size:12px}
.dbb-imgcode-footer .dbb-imgcode-primary{border-color:#5485ad; background:#28577e; font-weight:600}
.dbb-imgcode-footer button:disabled{opacity:.55; cursor:wait}
.dbb-imgcode-editor-notice{margin:8px 0; padding:10px 12px; border:1px solid #5685a7; border-radius:4px; background:#eaf4fb; color:#18374d; font:13px/1.4 sans-serif}
.dbb-imgcode-editor-notice.dbb-imgcode-warning{border-color:#bd8b39; background:#fff3d8; color:#573d12}
.dbb-editor-tools{box-sizing:border-box;max-width:100%;margin:4px 0;padding:5px 7px;background:#353535;color:#dedede;border:1px solid #676767;border-radius:4px;font:12px/1.45 sans-serif}
.dbb-editor-tools-bar,.dbb-editor-tool-panel{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.dbb-editor-tool-panel{margin-top:5px;padding-top:5px;border-top:1px solid #5c5c5c}
.dbb-editor-tools [hidden]{display:none!important}
.dbb-editor-tools button{border:1px solid #777;border-radius:3px;background:#484848;color:#eee;font:inherit;padding:3px 7px;cursor:pointer}
.dbb-editor-tools button:hover{background:#626262}
.dbb-editor-tools input:not([type=checkbox]){background:#282828;color:#eee;border:1px solid #797979;border-radius:3px;padding:3px 5px;max-width:100%;width:180px;box-sizing:border-box;font:inherit}
.dbb-editor-tools input[type=number]{width:90px}
.dbb-editor-tools label{display:flex;align-items:center;gap:3px}
.dbb-editor-tools-hint{color:#bababa}
.dbb-editor-tools-status:not(:empty){display:block;color:#ffdb91;overflow-wrap:anywhere;margin-top:3px}
.dbb-topic-check{background:#353535;color:#dedede;border:1px solid #676767;border-radius:4px;padding:6px 8px;margin:6px 0;max-width:100%;box-sizing:border-box;font:12px/1.45 sans-serif;overflow-wrap:anywhere}
.dbb-topic-check ul{margin:4px 0;padding-left:22px}
.dbb-topic-check ul:empty{display:none}
.dbb-topic-check li{padding:2px 0}
.dbb-topic-check a{color:#ffd27f;text-decoration:underline}
.dbb-topic-check button{margin-left:8px;color:#e5e5e5;background:#484848;border:1px solid #777;border-radius:3px;padding:3px 7px;font:inherit;cursor:pointer}
.dbb-topic-check button:disabled{opacity:.55;cursor:default}
.dbb-drafts{display:flex;align-items:center;flex-wrap:wrap;gap:6px;max-width:100%;margin:5px 0;padding:5px 7px;border:1px solid #616161;border-radius:4px;background:#353535;color:#dedede;font:12px/1.4 sans-serif;box-sizing:border-box}
.dbb-drafts-status{flex:1 1 200px;overflow-wrap:anywhere}
.dbb-drafts-error{color:#ffabab}
.dbb-drafts-picker{max-width:min(100%,290px);min-width:0;background:#292929;color:#eee;border:1px solid #767676;border-radius:3px;padding:2px 4px;font:inherit}
.dbb-drafts button{color:#e5e5e5;background:#494949;border:1px solid #777;border-radius:3px;padding:3px 7px;font:inherit;cursor:pointer}
.dbb-drafts button:disabled{opacity:.55;cursor:default}
.dbb-drafts button:hover:not(:disabled){background:#5b5b5b}
.dbb-drafts [hidden]{display:none!important}
.dbb-bbcheck-wrap{position:relative;display:block;min-width:0}
.dbb-bbcheck-layer{position:absolute;z-index:1;left:0;top:0;display:none;overflow:hidden;pointer-events:none;white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word;color:inherit}
.dbb-bbcheck-error{color:#ffabab;background:rgba(255,90,90,.15);text-decoration-line:underline;text-decoration-style:wavy;text-decoration-color:#ff9090;text-decoration-thickness:1px;border-radius:2px}
textarea.dbb-bbcheck-textarea.dbb-bbcheck-active{color:transparent!important;-webkit-text-fill-color:transparent!important;background-color:transparent!important;background-image:none!important;caret-color:#222}
textarea.dbb-bbcheck-textarea.dbb-bbcheck-active::selection{color:transparent!important;-webkit-text-fill-color:transparent!important;background:rgba(70,130,210,.32)!important}
.dbb-editor-gutter{position:absolute;z-index:3;overflow:hidden;pointer-events:none;box-sizing:border-box;border-right:1px solid rgba(128,128,128,.45);text-align:right;background-image:linear-gradient(rgba(128,128,128,.12),rgba(128,128,128,.12))}
.dbb-editor-line{position:absolute;left:0;right:4px;box-sizing:border-box;white-space:nowrap;opacity:.72;font:inherit}
.dbb-editor-line-error{opacity:1;color:#ffb3b3;background:#58282d;font-weight:700;border-radius:2px}
.dbb-bbcheck-jump{display:inline;padding:0;border:0;background:transparent;color:inherit;text-decoration:underline;font:inherit;font-weight:bold;cursor:pointer}
.dbb-bbcheck-status details{margin-top:3px}
.dbb-bbcheck-status summary{cursor:pointer}
.dbb-bbcheck-status{display:none;margin:4px 0 8px;padding:5px 8px;border-left:3px solid #ff9090;background:rgba(255,90,90,.10);color:#ffabab;font:12px/1.45 sans-serif;overflow-wrap:anywhere}
`;
  document.documentElement.appendChild(s);
}

async function init(){
  const settings = await browser.runtime.sendMessage({type:"getSettings"});
  const active = isEnabledForSite(settings,location.href) && isPhpBBPage(location.pathname);
  const report = () => browser.runtime.sendMessage({type:"drobbekPageState",active}).catch(()=>{});
  if (!active) return;
  window.addEventListener("pageshow",report);
  void report();

  injectStyles();

  // load textarea sizes cache
  const got = await browser.storage.local.get("textareaSizes");
  window.__drobbekSizes = got.textareaSizes || {};

  // posting enhancements
  const tas = getTextareas(document);
  if (settings.post.topicDuplicateCheck !== false) {
    try {
      if (DrobbekTopicIndex.page(location.href)?.kind === "viewforum") {
        void DrobbekTopicCheck.record(document,location.href).catch(()=>{});
      }
      for(const ta of tas) DrobbekTopicCheck.install(ta);
    } catch (e) { console.warn("Drobbek: kontrola možných duplicit se nepodařila.",e); }
  }
  if (settings.post.resizeTextarea) {
    for (const ta of tas) ensureResizableTextarea(ta, `${location.hostname}:${ta.name||"ta"}`);
  }
  if (settings.post.livePreview) {
    for (const ta of tas) createLivePreview(ta);
  }
  if (settings.post.quickMsgSmiles || settings.post.quickMsgBBtags) {
    // only for likely editor textarea(s)
    for (const ta of tas){
      if ((ta.name||"").toLowerCase()==="message" || (ta.name||"").toLowerCase()==="input" || tas.length===1){
        addQuickSmilesAndTags(ta,settings.post);
      }
    }
  }

  // view enhancements
  applyViewHides(settings);
  if (settings.post.clickableNicks) makeClickableNicks();
  try { DrobbekQuotes.install(settings.post); } catch (e) { console.warn("Drobbek: citace se nepodařilo inicializovat.", e); }

  if (/\/viewtopic\.php$/i.test(location.pathname)) {
    try { DrobbekFolding.install(document,settings.view,DrobbekView.collectPosts(document)); }
    catch (e) { console.warn("Drobbek – sbalování bloků",e); }
  }
  if (settings.view.internalLinkNames !== false && /\/viewtopic\.php$/i.test(location.pathname)) {
    void DrobbekInternalLinks.install(document,settings.view,DrobbekView.collectPosts(document))
      .catch(e=>console.warn("Drobbek – názvy interních odkazů",e));
  }
  // Warforum moderator image tools, each independently controlled in options.
  if (/viewtopic\.php/i.test(location.href)) {
    DrobbekModerator.install({
      imgToCode: settings.mod.imgToCode,
      removeImages: settings.mod.removeImages
    });
  }

  // modcp
  if (settings.view.modcpEdit && /modcp\.php/i.test(location.href) && location.hostname.includes("warforum")) {
    // Inject edit/delete buttons above post checkboxes (warforum specific)
    const boxes = document.getElementsByName("post_id_list[]");
    for (const b of boxes){
      const postId = b.value;
      const wrap = b.parentElement;
      if (!wrap) continue;
      const edit = document.createElement("a");
      edit.href = `https://${location.hostname}/posting.php?mode=editpost&p=${postId}`;
      edit.target="_blank";
      edit.textContent="Upravit";
      edit.style.marginRight="6px";
      const del = document.createElement("a");
      del.href = `https://${location.hostname}/posting.php?mode=delete&p=${postId}`;
      del.target="_blank";
      del.textContent="Smazat";
      del.style.marginRight="6px";
      wrap.insertBefore(del, b);
      wrap.insertBefore(edit, del);
    }
  }

  // message handler
  browser.runtime.onMessage.addListener(async (msg)=>{
    if (msg?.type==="setFilter") {
      const result = applyFilter(msg.filter,msg.author);
      if (msg.source === "contextMenu" && !result?.ok && result?.error) window.alert(result.error);
      return result;
    }
    if (msg?.type==="getFilter") {
      if (!/viewtopic\.php/i.test(location.href)) return {ok:false,filter:"all"};
      return DrobbekView.currentFilter(document);
    }
    if (msg?.type==="applyView") { 
      const s = await browser.runtime.sendMessage({type:"getSettings"});
      applyViewHides(s);
    }
    if (msg?.type==="harvestTopics") { await harvestTopicsWAR(); }
    if (msg?.type==="harvestFromUrl") {
      const result = await harvestFromUrlWAR(msg.url, msg.harvestId);
      if (settings.post.topicDuplicateCheck !== false && result?.ok && result.topics?.length) {
        try { await DrobbekTopicCheck.record(document,location.href,result.topics,msg.url); } catch {}
      }
      return result;
    }
    if (msg?.type==="isModeratorWarforum") {
      return {isModerator: DrobbekModerator.isModerator(document, location.hostname)};
    }
    if (msg?.type==="insertTemplate") {
      const s = await browser.runtime.sendMessage({type:"getSettings"});
      const t = s.predefined?.data?.[msg.index];
      const ta = document.activeElement?.tagName==="TEXTAREA" ? document.activeElement : (document.querySelector("textarea[name=message], textarea[name=input], textarea")||null);
      if (ta && t?.text) insertAtCursor(ta, t.text);
    }
    if (msg?.type==="getTemplate") {
      const s = await browser.runtime.sendMessage({type:"getSettings"});
      const t = s.predefined?.data?.[msg.index];
      return {text: t?.text || ""};
    }
    return undefined;
  });

  // Attach draft observers before pending moderator edits, so a change made
  // by IMG → CODE can also be saved without replacing any prior draft.
  if (settings.post.autoDrafts !== false) {
    for (const ta of tas) DrobbekDrafts.install(ta);
  }

  // If this is the edit page opened from the IMG → CODE tool, prepare the
  // selected BBCode changes in the textarea. The post is never submitted here.
  await DrobbekModerator.applyPendingEdit();

  // Extra editor controls must be inserted before the textarea gets a mirror
  // wrapper; otherwise the controls would shift the overlay relative to it.
  try {
    for (const ta of tas) DrobbekEditor.install(ta, settings.post);
  } catch (e) { console.warn("Drobbek: rozšířené ovládání editoru se nepodařilo načíst.", e); }

  // Line numbers and live BBCode checking are independently configurable.
  if (settings.post.internalCheck || settings.post.lineNumbers !== false) {
    const editorTextareas = tas.filter(ta => {
      const name = (ta.name || "").toLowerCase();
      return name === "message" || name === "input";
    });
    const targets = editorTextareas.length ? editorTextareas : (tas.length === 1 ? tas : []);
    for (const ta of targets) createBBCodeHighlighter(ta, {
      check: Boolean(settings.post.internalCheck),
      lineNumbers: settings.post.lineNumbers !== false
    });
  }

  // Validate BBCode in the form that is actually being submitted.
  if (settings.post.internalCheck) {
    document.addEventListener("submit", (e)=>{
      const form = e.target;
      if (!form || typeof form.querySelector !== "function") return;

      const ta = form.querySelector('textarea[name="message"], textarea[name="input"]')
        || form.querySelector("textarea");
      if (!ta) return;

      const errs = internalCheckBB(ta);
      if (errs.length){
        const ok = window.confirm(
          "Drobbek: Byly nalezeny možné chyby v BBCode značkách:\n\n"
          + errs.join("\n")
          + "\n\nChceš příspěvek přesto odeslat?"
        );
        if (!ok) e.preventDefault();
      }
    }, true);
  }
}

init();
