
function copyToClipboard(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.documentElement.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

const DEFAULTS = {
  post: {
    resizeTextarea: true,
    insertAtCursor: true,
    predefinedMsg: true,
    livePreview: true,
    autoDrafts: true,
    internalCheck: true,
    lineNumbers: true,
    quickMsgSmiles: true,
    quickMsgBBtags: true,
    searchNreplace: true,
    editorShortcuts: true,
    clickableNicks: true,
    quickQuote: true,
    selectedQuote: true,
    multiQuote: true,
    topicDuplicateCheck: true
  },
  view: {
    hideAvatars: false,
    internalLinkNames: true,
    foldQuotes: true,
    foldCode: true,
    foldHeight: 300,
    hideRanks: false,
    hideSign: false,
    hideDetails: false,
    modcpEdit: false
  },
  lists: {
    whitelist: "warforum.xyz",
    blacklist: ""
  },
  predefined: {
    data: []
  },
  mod: {
    imgToCode: true,
    removeImages: true,
    linkListHeaderFormat: "[size=20][color=#FFBB00]%letter[/color][/size]",
    linkListRowFormat: "[*][url=%link]%title[/url]",
  }
};

async function getSettings() {
  const got = await browser.storage.local.get(Object.keys(DEFAULTS));
  // merge defaults shallow
  return {
    ...DEFAULTS,
    ...got,
    post: {...DEFAULTS.post, ...(got.post||{})},
    view: {...DEFAULTS.view, ...(got.view||{})},
    lists: {...DEFAULTS.lists, ...(got.lists||{})},
    predefined: {...DEFAULTS.predefined, ...(got.predefined||{})},
    mod: {...DEFAULTS.mod, ...(got.mod||{})},
  };
}

function isLikelyPhpBB(url) {
  return /viewtopic\.php|posting\.php|privmsg\.php|modcp\.php|viewforum\.php/i.test(url);
}

function isWarforumHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return host === "warforum.xyz" || host.endsWith(".warforum.xyz");
}

function getSenderPageUrl(sender) {
  return sender?.url || sender?.tab?.url || "";
}

async function openImageCodeEdit(msg, sender) {
  try {
    const senderUrl = new URL(getSenderPageUrl(sender));
    const targetUrl = new URL(String(msg.editUrl || ""));
    const postId = String(msg.postId || "");
    const token = String(msg.token || "");
    const operation = msg.operation === "remove" ? "remove" : "convert";

    if (!isWarforumHost(senderUrl.hostname) || !/\/viewtopic\.php$/i.test(senderUrl.pathname) || targetUrl.origin !== senderUrl.origin) {
      return {ok:false, error:"Nepovolená doména nebo zdrojová stránka."};
    }
    if (!/\/posting\.php$/i.test(targetUrl.pathname) || targetUrl.searchParams.get("mode") !== "editpost") {
      return {ok:false, error:"Neplatná adresa editoru."};
    }
    if (!/^\d+$/.test(postId) || targetUrl.searchParams.get("p") !== postId) {
      return {ok:false, error:"Nepodařilo se ověřit ID příspěvku."};
    }
    if (!/^[a-z0-9-]{10,80}$/i.test(token)) {
      return {ok:false, error:"Neplatný identifikátor požadavku."};
    }
    const hashToken = new URLSearchParams(targetUrl.hash.replace(/^#/, "")).get("drobbek-imgcode");
    if (hashToken !== token) return {ok:false, error:"Nesouhlasí identifikátor editoru."};

    const selected = Array.isArray(msg.selectedImages) ? msg.selectedImages : [];
    if (!selected.length || selected.length > 100) {
      return {ok:false, error:"Neplatný počet vybraných obrázků."};
    }

    const selectedImages = [];
    for (const item of selected) {
      const occurrence = Number(item?.occurrence);
      const kind = item?.kind === "thumbnail" ? "thumbnail" : "image";
      const occurrenceCount = item?.occurrenceCount;
      if (occurrenceCount !== undefined &&
          (!Number.isInteger(occurrenceCount) || occurrenceCount < 1 || occurrenceCount > 10001 || occurrenceCount <= occurrence)) {
        return {ok:false, error:"Výběr obsahuje neplatný počet výskytů obrázku."};
      }
      if (!Number.isInteger(occurrence) || occurrence < 0 || occurrence > 10000) {
        return {ok:false, error:"Výběr obsahuje neplatné pořadí obrázku."};
      }

      let imageUrl = "";
      const rawImageUrl = String(item?.url || "");
      if (rawImageUrl) {
        try {
          const parsedImage = new URL(rawImageUrl);
          if ((parsedImage.protocol !== "http:" && parsedImage.protocol !== "https:") ||
              parsedImage.username || parsedImage.password || rawImageUrl.length > 2048) {
            return {ok:false, error:"Výběr obsahuje neplatný odkaz na obrázek."};
          }
          imageUrl = parsedImage.href;
        } catch (e) {
          return {ok:false, error:"Výběr obsahuje neplatný odkaz na obrázek."};
        }
      }

      let linkUrl = "";
      if (kind === "thumbnail") {
        try {
          const parsedLink = new URL(String(item?.linkUrl || ""));
          if ((parsedLink.protocol !== "http:" && parsedLink.protocol !== "https:") ||
              parsedLink.username || parsedLink.password || String(item.linkUrl).length > 2048) {
            return {ok:false, error:"Výběr obsahuje neplatný cílový odkaz thumbnailu."};
          }
          linkUrl = parsedLink.href;
        } catch (e) {
          return {ok:false, error:"Výběr obsahuje neplatný cílový odkaz thumbnailu."};
        }
      } else if (!imageUrl) {
        return {ok:false, error:"Výběr neobsahuje platný odkaz na obrázek."};
      }

      selectedImages.push({url:imageUrl, occurrence, kind, linkUrl,
        ...(occurrenceCount === undefined ? {} : {occurrenceCount})});
    }

    const key = "drobbekPendingImgCode_" + token;
    await browser.storage.local.set({
      [key]: {
        createdAt: Date.now(),
        origin: senderUrl.origin,
        postId,
        operation,
        selectedImages
      }
    });

    try {
      const tab = await browser.tabs.create({url:targetUrl.href, active:true});
      return {ok:true, tabId:tab?.id ?? null};
    } catch (e) {
      await browser.storage.local.remove(key);
      return {ok:false, error:"Editor se nepodařilo otevřít."};
    }
  } catch (e) {
    return {ok:false, error:"Požadavek na otevření editoru není platný."};
  }
}

async function consumeImageCodeEdit(msg, sender) {
  try {
    const token = String(msg.token || "");
    if (!/^[a-z0-9-]{10,80}$/i.test(token)) return {ok:false};

    const pageUrl = new URL(getSenderPageUrl(sender));
    if (!isWarforumHost(pageUrl.hostname) || !/\/posting\.php$/i.test(pageUrl.pathname) ||
        pageUrl.searchParams.get("mode") !== "editpost") {
      return {ok:false};
    }
    const hashToken = new URLSearchParams(pageUrl.hash.replace(/^#/, "")).get("drobbek-imgcode");
    if (hashToken !== token) return {ok:false};

    const key = "drobbekPendingImgCode_" + token;
    const stored = await browser.storage.local.get(key);
    const pending = stored[key];
    if (!pending) return {ok:false};

    if (Date.now() - Number(pending.createdAt || 0) > 15 * 60 * 1000) {
      await browser.storage.local.remove(key);
      return {ok:false, expired:true};
    }

    if (pageUrl.origin !== pending.origin || pageUrl.searchParams.get("p") !== pending.postId) {
      return {ok:false};
    }

    await browser.storage.local.remove(key);
    return {ok:true, pending};
  } catch (e) {
    return {ok:false};
  }
}

async function sendToActive(msg) {
  const [tab] = await browser.tabs.query({active: true, currentWindow: true});
  if (!tab?.id) return;
  try { await browser.tabs.sendMessage(tab.id, msg); } catch(e) {}
}

async function ensureContextMenus() {
  try {
    await browser.contextMenus.removeAll();
    browser.contextMenus.create({id:"drobbek_filter_all", title:"Drobbek: Všechny příspěvky", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_filter_links", title:"Drobbek: Pouze s odkazy (CODE)", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_filter_nolinks", title:"Drobbek: Pouze bez odkazů (CODE)", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_filter_mods", title:"Drobbek: Pouze moderátorské", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_filter_my", title:"Drobbek: Pouze vlastní", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_filter_myreact", title:"Drobbek: Pouze vlastní a reakce na mě", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_harvest", title:"Drobbek: Vytvořit seznam topiců (WAR forum)", contexts:["page"]});
    browser.contextMenus.create({id:"drobbek_open_options", title:"Drobbek: Nastavení", contexts:["page"]});
  } catch (e) {
    // ignore
  }
}

browser.runtime.onInstalled.addListener(async () => {
  // initialize defaults if empty
  const existing = await browser.storage.local.get(null);
  if (!existing || Object.keys(existing).length === 0) {
    await browser.storage.local.set(DEFAULTS);
  }
  await ensureContextMenus();
});

browser.runtime.onStartup.addListener(async () => {
  await ensureContextMenus();
});


browser.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.url) return;
  if (!isLikelyPhpBB(tab.url) && info.menuItemId !== "drobbek_open_options") return;
  const map = {
    drobbek_filter_all: "all",
    drobbek_filter_links: "links",
    drobbek_filter_nolinks: "nolinks",
    drobbek_filter_mods: "mods",
    drobbek_filter_my: "my",
    drobbek_filter_myreact: "myreact"
  };
  if (map[info.menuItemId]) {
    await browser.tabs.sendMessage(tab.id, {type:"setFilter", filter: map[info.menuItemId], source:"contextMenu"});
  } else if (info.menuItemId === "drobbek_harvest") {
    const u = tab.url || "";
    const page = browser.runtime.getURL("ui/harvest.html") + "?tabId=" + encodeURIComponent(String(tab.id)) + "#" + encodeURIComponent(u);
    await browser.tabs.create({url: page});
  } else if (info.menuItemId === "drobbek_open_options") {
    await browser.runtime.openOptionsPage();
  }
});

const quoteQueue = DrobbekQuoteQueue.createStore();
browser.tabs.onRemoved.addListener(tabId => quoteQueue.removeTab(tabId));

let topicIndexQueue = Promise.resolve();
browser.runtime.onMessage.addListener(async (msg, sender) => {
  if (["topicIndexRead","topicIndexAdd","topicIndexClear"].includes(msg?.type)) {
    const run = topicIndexQueue.then(async () => {
      if ((await getSettings()).post.topicDuplicateCheck === false) return {ok:false};
      return DrobbekTopicIndex.handle(msg,sender,browser.storage.local);
    });
    topicIndexQueue = run.catch(()=>{});
    try { return await run; } catch { return {ok:false}; }
  }
  if (msg?.type === "quoteQueue") {
    return quoteQueue.handle(msg, sender);
  }
  if (msg?.type === "openImageCodeEdit") {
    return await openImageCodeEdit(msg, sender);
  }
  if (msg?.type === "consumeImageCodeEdit") {
    return await consumeImageCodeEdit(msg, sender);
  }
  if (msg?.type === "getSettings") {
    return await getSettings();
  }
  if (msg?.type === "setSettings") {
    await browser.storage.local.set(msg.data || {});
    return {ok:true};
  }
  if (msg?.type === "copyToClipboard") {
    const ok = copyToClipboard(String(msg.text || ""));
    return {ok};
  }
  if (msg?.type === "openTextTab") {
    const text = String(msg.text || "");
    const title = String(msg.title || "Drobbek výstup");
    const html = "<!doctype html><meta charset=\"utf-8\"><title>"+title.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")+"</title>" +
      "<style>body{font:13px/1.4 monospace;margin:12px}pre{white-space:pre-wrap;word-break:break-word}</style>" +
      "<pre>"+text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")+"</pre>";
    const url = "data:text/html;charset=utf-8," + encodeURIComponent(html);
    await browser.tabs.create({url});
    return {ok:true};
  }
  if (msg?.type === "openOptions") {
    await browser.runtime.openOptionsPage();
    return {ok:true};
  }
  return undefined;
});
