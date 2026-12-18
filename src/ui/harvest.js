const $ = (id)=>document.getElementById(id);
const statusEl = $("status");

const collator = new Intl.Collator('cs-CZ', {sensitivity:'base', numeric:true});

function normalizeTitleForDup(input) {
  // Normalize for "user-created duplicates": ignore case/diacritics/punctuation, unify whitespace,
  // and treat Roman numerals (I, II, III...) as equivalent to Arabic digits.
  let s = String(input || "").trim().toLowerCase();
  if (!s) return "";
  // Remove diacritics
  try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
  // Replace common punctuation with spaces
  s = s.replace(/[^a-z0-9]+/g, " ").trim();
  if (!s) return "";
  const romanMap = {
    i:1, ii:2, iii:3, iv:4, v:5, vi:6, vii:7, viii:8, ix:9, x:10,
    xi:11, xii:12, xiii:13, xiv:14, xv:15, xvi:16, xvii:17, xviii:18, xix:19, xx:20
  };
  const parts = s.split(/\s+/g).map(p => {
    const v = romanMap[p];
    return v ? String(v) : p;
  });
  return parts.join(" ").trim();
}

const DEFAULT_TPL_HEADER = `[size=20][color=#FFBB00]%letter[/color][/size]\n[list]`;
const DEFAULT_TPL_ROW = `[*][url=%link]%title[/url]`;

let startTime = null;
let timerInterval = null;

let state = {
  activeTabId: null,
  currentUrl: null,
  topics: [],
  subforums: [],
  selectedLetters: new Set(),
  currentPage: 0,
  totalPages: 0,
  currentHarvestId: null,
};

function firstLetter(title) {
  const t = (title || "").trim();
  if (!t) return "#";

  // Czech special letter: "CH" is treated as its own letter (after H)
  const up2 = t.slice(0, 2).toUpperCase();
  if (up2 === "CH") return "CH";

  // Digits bucket
  let ch = t[0].toUpperCase();
  if (ch >= "0" && ch <= "9") return "0-9";

  // If the first character is one of Czech letters (incl. diacritics), keep it as-is
  const czLetters = new Set(["#","0-9","A","Á","B","C","Č","D","Ď","E","É","Ě","F","G","H","CH","I","Í","J","K","L","M","N","Ň","O","Ó","P","Q","R","Ř","S","Š","T","Ť","U","Ú","Ů","V","W","X","Y","Ý","Z","Ž"]);
  if (czLetters.has(ch)) return ch;

  // Otherwise fold diacritics to base Latin letter
  try {
    ch = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch (e) { }

  if (ch >= "A" && ch <= "Z") return ch;

  return "#"; // symbols / punctuation / other
}





function formatElapsed(ms) {
  const s = Math.floor(ms/1000);
  const h = Math.floor(s/3600);
  const m = Math.floor((s%3600)/60);
  const ss = s%60;
  return (h>0?String(h).padStart(2,"0")+":":"") +
         String(m).padStart(2,"0")+":" +
         String(ss).padStart(2,"0");
}
function setStatus(msg) { statusEl.textContent = msg || ""; }
// průběh harvestu z content scriptu
browser.runtime.onMessage.addListener((msg) => {
  try {
    if (msg?.type !== "harvestProgress") return;
    if (!state.currentHarvestId || msg.harvestId !== state.currentHarvestId) return;
    const p = Number(msg.page||0);
    const t = Number(msg.total||0);
    if (p && t) { state.currentPage = p; state.totalPages = t; const et = startTime ? formatElapsed(Date.now()-startTime) : ""; setStatus(`Strana ${p}/${t} – ${et || ""}`.trim()); }
  } catch(e) {}
});



async function requireModerator() {
  try {
    if (!state.activeTabId) return false;
    const res = await browser.tabs.sendMessage(state.activeTabId, {type:"isModeratorWarforum"});
    return !!res?.isModerator;
  } catch (e) {
    return false;
  }
}


function applyTemplate(tpl, vars) {
  return String(tpl || "")
    .replaceAll("%letter", vars.letter ?? "")
    .replaceAll("%title", vars.title ?? "")
    .replaceAll("%link", vars.link ?? "");
}

async function loadFormatPrefs() {
  const got = await browser.storage.local.get(["drobbekTplHeader","drobbekTplRow"]);
  const header = (typeof got.drobbekTplHeader === "string") ? got.drobbekTplHeader : DEFAULT_TPL_HEADER;
  const row = (typeof got.drobbekTplRow === "string") ? got.drobbekTplRow : DEFAULT_TPL_ROW;
  return {header, row};
}

async function saveFormatPrefs(header, row) {
  await browser.storage.local.set({
    drobbekTplHeader: String(header ?? ""),
    drobbekTplRow: String(row ?? "")
  });
}

function buildLetters() {
  const grid = $("letters");
  grid.replaceChildren();

  // Czech alphabet order (includes diacritics and CH as a separate letter)
  const letters = ["#","0-9","A","Á","B","C","Č","D","Ď","E","É","Ě","F","G","H","CH","I","Í","J","K","L","M","N","Ň","O","Ó","P","Q","R","Ř","S","Š","T","Ť","U","Ú","V","W","X","Y","Ý","Z","Ž"];

  for (const l of letters) {
    const d = document.createElement("div");
    d.className = "letter";
    d.textContent = l;
    d.dataset.letter = l;
    d.addEventListener("click", ()=>{
      if (state.selectedLetters.has(l)) state.selectedLetters.delete(l);
      else state.selectedLetters.add(l);
      renderLetters();
    });
    grid.appendChild(d);
  }
  state.selectedLetters = new Set(letters);
  renderLetters();
}

function renderLetters() {
  for (const el of document.querySelectorAll(".letter")) {
    const l = el.dataset.letter;
    el.classList.toggle("on", state.selectedLetters.has(l));
  }
}

function renderSubforums() {
  const sel = $("subforum");
  sel.replaceChildren();
  if (state.currentUrl) {
    const opt = document.createElement("option");
    opt.value = "__current__";
    opt.textContent = "Aktuální fórum (stránka, kde jsi spustil generování)";
    sel.appendChild(opt);
  }
  const subs = [...state.subforums].sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0));
  for (const s of subs) {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.name || s.url || s.id;
    sel.appendChild(opt);
  }
}

async function storeSubforum(sf) {
  if (!sf?.id) return;
  const list = state.subforums.filter(x=>x.id !== sf.id);
  list.push({id: sf.id, name: sf.name || sf.id, url: sf.url || "", lastUsed: Date.now()});
  state.subforums = list;
  await browser.storage.local.set({warforumSubforums: list});
  renderSubforums();
}

async function loadInitial() {
  const hash = new URL(location.href).hash.slice(1);
  if (hash) state.currentUrl = decodeURIComponent(hash);

  const qs = new URL(location.href).searchParams;
  const tabIdParam = qs.get("tabId");
  state.activeTabId = tabIdParam ? Number(tabIdParam) : null;
  if (!state.activeTabId) {
    const [tab] = await browser.tabs.query({active:true, currentWindow:true});
    state.activeTabId = tab?.id ?? null;
    if (!state.currentUrl) state.currentUrl = tab?.url ?? null;
  }

  const got = await browser.storage.local.get("warforumSubforums");
  state.subforums = Array.isArray(got.warforumSubforums) ? got.warforumSubforums : [];

  renderSubforums();
  buildLetters();

  $("loadTopics").addEventListener("click", onLoadTopics);
  $("generate").addEventListener("click", onGenerate);
  $("copy").addEventListener("click", onCopy);

  initTabs();
  const prefs = await loadFormatPrefs();
  $("tplHeader").value = prefs.header;
  $("tplRow").value = prefs.row;
  $("resetFormat").addEventListener("click", ()=>{
    $("tplHeader").value = DEFAULT_TPL_HEADER;
    $("tplRow").value = DEFAULT_TPL_ROW;
  });
  $("saveFormat").addEventListener("click", async ()=>{
    await saveFormatPrefs($("tplHeader").value, $("tplRow").value);
    setStatus("Uloženo.");
    setTimeout(()=>setStatus(""), 1200);
  });
  $("selAll").addEventListener("click", ()=>selectAll(true));
  $("selNone").addEventListener("click", ()=>selectAll(false));
  $("sel09").addEventListener("click", ()=>{ state.selectedLetters.add("0-9"); renderLetters(); });
}

function selectAll(on) {
  const letters = ["#","0-9","A","Á","B","C","Č","D","Ď","E","É","Ě","F","G","H","CH","I","Í","J","K","L","M","N","Ň","O","Ó","P","Q","R","Ř","S","Š","T","Ť","U","Ú","V","W","X","Y","Ý","Z","Ž"]; for (let c=65;c<=90;c++) letters.push(String.fromCharCode(c));
  state.selectedLetters = on ? new Set(letters) : new Set();
  renderLetters();
}

async function onLoadTopics() {
  startTime = Date.now();
  state.currentPage = 0;
  state.totalPages = 0;
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (startTime) {
      const t = formatElapsed(Date.now()-startTime);
      if (state.totalPages) setStatus(`Strana ${state.currentPage}/${state.totalPages} – ${t}`);
      else setStatus(`Běží ${t}`);
    }
  }, 1000);
  const isMod = await requireModerator();
  if (!isMod) { setStatus("Pouze pro moderátory."); alert("Drobbek: Tato funkce je dostupná pouze moderátorům."); if (timerInterval) { clearInterval(timerInterval); timerInterval=null; } startTime=null; return; }
  setStatus("Načítám témata…");
  $("step2").style.display = "none";
  $("step3").style.display = "none";

  let url = state.currentUrl;
  const chosen = $("subforum").value;
  if (chosen && chosen !== "__current__") {
    const sf = state.subforums.find(x=>x.id === chosen);
    if (sf?.url) url = sf.url;
  }
  if (!url) { setStatus("Chybí URL."); return; }
  if (!state.activeTabId) { setStatus("Nelze zjistit aktivní panel."); return; }

  try {
    state.currentHarvestId = String(Date.now()) + "-" + Math.random().toString(16).slice(2);
    const res = await browser.tabs.sendMessage(state.activeTabId, {type:"harvestFromUrl", url, harvestId: state.currentHarvestId});
    if (!res?.ok) throw new Error(res?.error || "Neznámá chyba");
    state.topics = res.topics || [];
    if (res.subforum) await storeSubforum(res.subforum);
    const errCount = Array.isArray(res.errors) ? res.errors.length : 0;
    const meta = res.meta || {};
    const metaTxt = (meta.totalPages ? `, stránek: ${meta.totalPages}` : ``) + (meta.step ? `, krok: ${meta.step}` : ``);
    setStatus(`Načteno témat: ${state.topics.length}` + metaTxt + (errCount ? ` (chyby: ${errCount})` : ``));
    $("step2").style.display = "block";
  } catch (e) {
    setStatus("Chyba: " + e);
  } finally {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    startTime = null;
  }
}

function formatBBCode(topics, letters, headerTpl, rowTpl, postLimit=31000) {
  // Detect "human duplicates" by normalized title (case/diacritics/punctuation + Roman numerals).
  const dupGroups = new Map(); // normTitle -> array of topics
  for (const t of (topics || [])) {
    const norm = normalizeTitleForDup(t?.title);
    if (!norm) continue;
    const arr = dupGroups.get(norm) || [];
    arr.push(t);
    dupGroups.set(norm, arr);
  }
  const dupNorms = [...dupGroups.entries()].filter(([k,arr]) => (arr?.length || 0) > 1);

  const map = {};
  for (const t of topics) {
    const l = firstLetter(t.title);
    const key = (l === "0-9") ? "0-9" : l;
    if (!letters.has(key)) continue;
    (map[key] = map[key] || []).push(t);
  }

  // Czech alphabetical sorting by title inside each group (diacritics handled by cs-CZ collator)
  for (const k of Object.keys(map)) {
    map[k].sort((a,b)=>collator.compare(a.title || "", b.title || ""));
  }

  const keys = Object.keys(map).sort((a,b)=>{
    const order = ["#","0-9","A","Á","B","C","Č","D","Ď","E","É","Ě","F","G","H","CH","I","Í","J","K","L","M","N","Ň","O","Ó","P","Q","R","Ř","S","Š","T","Ť","U","Ú","V","W","X","Y","Ý","Z","Ž"];
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia !== -1 || ib !== -1) {
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    }
    return a.localeCompare(b);
  });

  const wantsList = /\[list\]/i.test(headerTpl);
  const headerHasPart = /%part/i.test(headerTpl) || /%letterpart/i.test(headerTpl);

  let out = "";

  // Optional report section at the top (only if duplicates were found)
  if (dupNorms.length) {
    out += `[b]Duplicitní témata podle názvu:[/b] (${dupNorms.length} skupin)\n[list]\n`;
    for (const [norm, arr] of dupNorms) {
      // Sort within group: prefer older first (lower topicId). If topicId missing, keep original order.
      const sorted = [...arr].sort((a,b)=>{
        const ai = Number.isFinite(a?.topicId) ? a.topicId : Infinity;
        const bi = Number.isFinite(b?.topicId) ? b.topicId : Infinity;
        if (ai !== bi) return ai - bi;
        return 0;
      });

      const lines = sorted.map((t, idx) => {
        const meta = [
          (Number.isFinite(t?.topicId) ? `t=${t.topicId}` : ""),
          (t?.author ? `autor: ${t.author}` : ""),
        ].filter(Boolean).join(", ");
        const meta2 = t?.lastPost ? ` – ${t.lastPost}` : "";
        return `    [*] ${idx+1}. [url=${t.href}]${t.title}[/url]${meta ? ` (${meta})` : ""}${meta2}`;
      }).join("\n");

      out += `[*] ${arr.length}× – ${arr[0].title}
[list]
${lines}
[/list]
`;
    }
    out += `[/list]\n\n`;
  }

  for (const k of keys) {
    let part = 1;
    let chunkRows = [];

    const varsFor = (p)=>({ letter: k, part: String(p), letterpart: `${k}${p}` });

    const headerFor = (p)=>applyTemplate(headerTpl, varsFor(p));
    const closeFor = ()=> (wantsList ? "[/list]" : "");

    const chunkText = (p, rows)=> {
      let header = headerFor(p);
      // If user template doesn't support %part/%letterpart but we split to parts >1,
      // at least append the number to %letter for header rendering.
      if (!headerHasPart && p > 1) {
        header = applyTemplate(headerTpl, {letter: `${k}${p}`, part: String(p), letterpart: `${k}${p}`});
      }
      let s = header + "\n";
      for (const r of rows) s += r + "\n";
      const close = closeFor();
      if (close) s += close + "\n";
      s += "\n";
      return s;
    };

    // Base length for current part (header + close + spacing)
    let currentLen = headerFor(part).length + 1; // header + \n
    const closeLen = closeFor().length ? (closeFor().length + 1) : 0; // close + \n
    currentLen += closeLen + 1; // extra blank line

    let rowsInChunk = 0;

    for (const t of map[k]) {
      const norm = normalizeTitleForDup(t.title);
      const isDup = !!(norm && dupGroups.get(norm) && dupGroups.get(norm).length > 1);
      const titleWithDup = isDup ? `${t.title} (DUP)` : t.title;
      const row = applyTemplate(rowTpl, {letter: k, part: String(part), letterpart: `${k}${part}`, title: titleWithDup, link: t.href});
      const addLen = row.length + 1; // row + \n

      // If adding this row would exceed limit, flush current chunk (if it has content)
      if (rowsInChunk > 0 && (currentLen + addLen + closeLen) > postLimit) {
        out += chunkText(part, chunkRows);
        part += 1;
        chunkRows = [];
        rowsInChunk = 0;

        currentLen = headerFor(part).length + 1 + closeLen + 1;
      }

      chunkRows.push(row);
      rowsInChunk += 1;
      currentLen += addLen;

      // If even a single row is longer than the limit, we still include it (can't split topic line).
    }

    if (chunkRows.length) {
      out += chunkText(part, chunkRows);
    }
  }

  return out.trimEnd() + "\n";
}

async function onGenerate() {
  if (!state.topics?.length) { setStatus("Nejsou načtená témata."); return; }
  // Use current values from UI (even if not saved yet)
  const headerTpl = ($("tplHeader")?.value ?? "").trim() || DEFAULT_TPL_HEADER;
  const rowTpl = ($("tplRow")?.value ?? "").trim() || DEFAULT_TPL_ROW;

  $("output").value = formatBBCode(state.topics, state.selectedLetters, headerTpl, rowTpl);
  $("step3").style.display = "block";
  setStatus("Vygenerováno.");
}

async function onCopy() {
  const text = $("output").value || "";
  if (!text) return;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {}
  if (!ok) {
    try { const res = await browser.runtime.sendMessage({type:"copyToClipboard", text}); ok = !!res?.ok; } catch (e) {}
  }
  setStatus(ok ? "Zkopírováno." : "Nelze kopírovat.");
}

function initTabs() {
  const btnGen = $("tabGenerate");
  const btnFmt = $("tabFormat");
  const panelGen = document.getElementById("panelGenerate");
  const panelFmt = document.getElementById("panelFormat");

  function show(which) {
    const gen = which === "gen";
    btnGen.classList.toggle("on", gen);
    btnFmt.classList.toggle("on", !gen);
    panelGen.style.display = gen ? "block" : "none";
    panelFmt.style.display = gen ? "none" : "block";
  }

  btnGen.addEventListener("click", ()=>show("gen"));
  btnFmt.addEventListener("click", ()=>show("fmt"));

  show("gen");
}

loadInitial();
