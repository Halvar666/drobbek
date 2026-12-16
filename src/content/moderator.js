(function (global) {
  "use strict";

  const POST_BODY_SELECTOR = ".postbody, .post_body, .postbody-content";
  const PENDING_PREFIX = "drobbekPendingImgCode_";
  const PENDING_TTL_MS = 15 * 60 * 1000;

  function isWarforumHost(hostname) {
    const host = String(hostname || "").toLowerCase();
    return host === "warforum.xyz" || host.endsWith(".warforum.xyz");
  }

  function isModerator(doc, hostname) {
    try {
      if (!isWarforumHost(hostname || global.location.hostname)) return false;
      if (doc.querySelector('a[href*="modcp.php"]')) return true;
      const text = (doc.body?.textContent || "").toLowerCase();
      return text.includes("moderovat toto fórum") || text.includes("moderovat toto forum");
    } catch (e) {
      return false;
    }
  }

  function normalizeImageUrl(raw, baseHref) {
    const value = String(raw || "").trim().replace(/&amp;/gi, "&");
    if (!value) return "";

    let url;
    try {
      url = new URL(value, baseHref || global.location.href);
    } catch (e) {
      return "";
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (url.username || url.password) return "";

    // Warforum itself rewrites the three retired host names in image src
    // attributes, including their subdomains. Keep the subdomain, full path
    // and query intact: different CDN shards/assets must not be conflated.
    const host = url.hostname.toLowerCase();
    const aliases = {
      "postimg.org": "postimg.cc",
      "pixxxels.org": "pixxxels.cc",
      "pixhost.org": "pixhost.to"
    };
    for (const [from,to] of Object.entries(aliases)) {
      if (host === from || host.endsWith("." + from)) {
        url.hostname = host.slice(0, host.length - from.length) + to;
        break;
      }
    }
    // Postimages URLs are often upgraded from HTTP to HTTPS. Only equate
    // protocols for this known hosting family and standard ports.
    if (!url.port && (url.hostname === "postimg.cc" || url.hostname.endsWith(".postimg.cc"))) {
      url.protocol = "https:";
    }
    return url.href;
  }

  function cleanUrlAttribute(value) {
    return String(value || "").trim().replace(/^(['"])([\s\S]*)\1$/, "$2");
  }

  function imageKey(kind, url) {
    return kind + ":" + url;
  }

  // Read only actual complete image blocks; BBCode examples inside protected
  // literal blocks must never become editable image candidates.
  function collectImageTags(source, baseHref) {
    const text = String(source ?? "");
    const pattern = /\[(code|noparse|pre)(?:\s*=[^\]\r\n]*)?\s*\][\s\S]*?(?:\[\/\1\s*\]|$)|\[url\s*=\s*([^\]]+)\]\s*\[img\]([\s\S]*?)\[\/img\]\s*\[\/url\]|\[img\]([\s\S]*?)\[\/img\]/gi;
    const entries = [];
    const counts = new Map();
    for (const match of text.matchAll(pattern)) {
      if (match[1]) continue;
      const isThumbnail = match[2] !== undefined;
      const kind = isThumbnail ? "thumbnail" : "image";
      const rawLinkUrl = isThumbnail ? cleanUrlAttribute(match[2]) : "";
      const rawImageUrl = cleanUrlAttribute(isThumbnail ? match[3] : match[4]);
      // Avoid interpreting damaged/relative tags as a different image.
      if (!/^https?:\/\//i.test(rawImageUrl) || /[\r\n]/.test(rawImageUrl) ||
          /\[\/?[a-z][a-z0-9_-]*(?:\s*=|\s*\])/i.test(rawImageUrl)) continue;
      if (isThumbnail && !/^https?:\/\//i.test(rawLinkUrl)) continue;
      const normalizedImage = normalizeImageUrl(rawImageUrl,baseHref);
      const normalizedLink = isThumbnail ? normalizeImageUrl(rawLinkUrl,baseHref) : "";
      if (!normalizedImage || (isThumbnail && !normalizedLink)) continue;
      const normalized = isThumbnail ? normalizedLink : normalizedImage;
      const key = imageKey(kind,normalized);
      const occurrence = counts.get(key) || 0;
      counts.set(key,occurrence + 1);
      entries.push({
        index:entries.length, start:match.index, end:match.index + match[0].length,
        rawTag:match[0], kind, rawImageUrl, rawLinkUrl, normalized, key, occurrence
      });
    }
    return entries.map(entry => ({...entry,occurrenceCount:counts.get(entry.key)}));
  }

  function replaceSourceImageTags(source, entries, selectedIndices, operation) {
    const original = String(source ?? "");
    const mode = operation === "remove" ? "remove" : "convert";
    const indices = Array.from(new Set(selectedIndices));
    if (!indices.length || indices.length > 100) {
      return {ok:false,text:original,changed:0,missing:indices.length,reason:"empty-or-invalid-selection"};
    }
    const selected = indices.map(i => Number.isInteger(i) ? entries[i] : null);
    if (selected.some(entry => !entry || original.slice(entry.start,entry.end) !== entry.rawTag)) {
      return {ok:false,text:original,changed:0,missing:indices.length,reason:"source-changed"};
    }
    selected.sort((a,b) => a.start-b.start);
    let cursor = 0;
    let text = "";
    for (const entry of selected) {
      if (entry.start < cursor) return {ok:false,text:original,changed:0,missing:indices.length,reason:"overlap"};
      text += original.slice(cursor,entry.start);
      if (mode === "convert") {
        text += entry.kind === "thumbnail"
          ? "[code]" + entry.rawLinkUrl + "[/code]"
          : entry.rawTag.replace(/^\[img\]/i,"[code]").replace(/\[\/img\]$/i,"[/code]");
      }
      cursor = entry.end;
    }
    return {ok:true,text:text+original.slice(cursor),changed:selected.length,missing:0,reason:"ok"};
  }

  function replaceSelectedImageTags(source, selected, baseHref, operation) {
    const original = String(source ?? "");
    const entries = collectImageTags(original,baseHref);
    const byKey = new Map();
    for (const entry of entries) {
      if (!byKey.has(entry.key)) byKey.set(entry.key,[]);
      byKey.get(entry.key).push(entry);
    }
    const matched = new Set();
    let missing = 0;
    for (const item of (Array.isArray(selected) ? selected : [])) {
      const occurrence = Number(item?.occurrence);
      const kind = item?.kind === "thumbnail" ? "thumbnail" : "image";
      const normalized = normalizeImageUrl(cleanUrlAttribute(kind === "thumbnail" ? item?.linkUrl : item?.url),baseHref);
      const candidates = byKey.get(imageKey(kind,normalized)) || [];
      const count = item?.occurrenceCount;
      const candidate = candidates[occurrence];
      // If aliases create duplicate URLs, verify the number of occurrences
      // agrees between the displayed post and source before using their order.
      if (!Number.isInteger(occurrence) || occurrence < 0 || !normalized ||
          !candidate || matched.has(candidate.index) ||
          (Number.isInteger(count) && count !== candidates.length) ||
          (count === undefined && candidates.length > 1)) {
        missing++;
        continue;
      }
      matched.add(candidate.index);
    }
    const matchedIndices = [...matched];
    if (missing || !matched.size) {
      return {ok:false,text:original,changed:matched.size,missing,
        reason:missing ? "not-all-matched" : "empty-selection",matchedIndices};
    }
    return {...replaceSourceImageTags(original,entries,matchedIndices,operation),matchedIndices};
  }

  function getPostBodies(doc) {
    const found = Array.from(doc.querySelectorAll(POST_BODY_SELECTOR));
    const candidates = found.length ? found : Array.from(doc.querySelectorAll("div.post, article.post"));
    // Avoid duplicate controls when a theme nests one supported post-body class
    // inside another supported wrapper.
    return candidates.filter((node) => !candidates.some((other) => other !== node && other.contains(node)));
  }

  function getPostIdFromNode(node, baseHref) {
    if (!node) return null;
    const ids = new Set();

    const editLinks = [];
    if (node.matches?.("a[href]")) editLinks.push(node);
    editLinks.push(...Array.from(node.querySelectorAll?.('a[href*="posting.php"]') || []));

    for (const link of editLinks) {
      try {
        const url = new URL(link.getAttribute("href"), baseHref || global.location.href);
        if (!/\/posting\.php$/i.test(url.pathname)) continue;
        if (url.searchParams.get("mode") !== "editpost") continue;
        const postId = url.searchParams.get("p");
        if (/^\d+$/.test(postId || "")) ids.add(postId);
      } catch (e) {}
    }
    if (ids.size === 1) return Array.from(ids)[0];
    if (ids.size > 1) return null;

    const dataPostId = node.getAttribute?.("data-post-id");
    if (/^\d+$/.test(dataPostId || "")) return dataPostId;

    const idMatch = String(node.id || "").match(/^(?:p|post)[_-]?(\d+)$/i);
    if (idMatch) return idMatch[1];

    // phpBB/Warforum stores the numeric post anchor in the containing table
    // row, often in the sibling author/profile cell rather than inside .postbody.
    // Only inspect numeric anchors once we reach that row; links inside the
    // message body may point to other posts and must not be used as its identity.
    if (node.matches?.("tr")) {
      const numericAnchors = new Set();
      const anchors = [];
      if (node.matches?.("a[name], a[id]")) anchors.push(node);
      anchors.push(...Array.from(node.querySelectorAll?.("a[name], a[id]") || []));
      for (const anchor of anchors) {
        const value = anchor.getAttribute("name") || anchor.id || "";
        if (/^\d+$/.test(value)) numericAnchors.add(value);
      }
      if (numericAnchors.size === 1) return Array.from(numericAnchors)[0];
    }

    return null;
  }

  function findPostId(body) {
    let node = body;
    for (let depth = 0; node && node !== document.body && depth < 12; depth++, node = node.parentElement) {
      // Do not skip ancestors merely because they contain nested .postbody
      // spans. A single phpBB post may contain several such spans, while its
      // unique editpost link lives in their common parent.
      const postId = getPostIdFromNode(node, global.location.href);
      if (postId) return postId;
    }
    return null;
  }

  function getImageCandidates(body) {
    const images = Array.from(body.querySelectorAll("img"));
    const occurrences = new Map();
    const result = [];
    const forumHost = String(global.location.hostname || "").toLowerCase();

    function isForumHost(hostname) {
      const host = String(hostname || "").toLowerCase();
      return host === forumHost || host === "warforum.xyz" || host.endsWith(".warforum.xyz");
    }

    // No image-host allowlist: any external HTTP(S) destination may be an
    // image-host page or CDN. Warforum's own links are excluded.
    function isExternalUrl(value) {
      const normalized = normalizeImageUrl(value, global.location.href);
      if (!normalized) return "";
      try {
        const parsed = new URL(normalized);
        return isForumHost(parsed.hostname) ? "" : normalized;
      } catch (e) {
        return "";
      }
    }

    function unwrapProxyUrl(value) {
      try {
        const parsed = new URL(value, global.location.href);
        for (const key of [
          "url", "image", "img", "src", "target", "redirect",
          "redirect_url", "to", "link", "u", "mediaurl"
        ]) {
          const nested = parsed.searchParams.get(key);
          if (nested) {
            const external = isExternalUrl(nested);
            if (external) return external;
          }
        }
      } catch (e) {}
      return "";
    }

    for (const image of images) {
      if (image.closest(".postprofile, .signature, .sig, .avatar, .smilies, .smiley, .post-buttons, .profile-icons")) continue;

      const markers = [
        image.className,
        image.id,
        image.getAttribute("alt"),
        image.getAttribute("title")
      ].join(" ");
      if (/(?:smil|avatar|rank|logo|spacer|button|flag|profile-icon)/i.test(markers)) continue;

      const sourceValues = [
        image.getAttribute("data-original"),
        image.getAttribute("data-original-src"),
        image.getAttribute("data-original-url"),
        image.getAttribute("data-image-url"),
        image.getAttribute("data-src"),
        image.getAttribute("data-lazy-src"),
        image.getAttribute("data-full-src"),
        image.getAttribute("data-image"),
        image.getAttribute("data-url"),
        image.getAttribute("src"),
        image.currentSrc,
        image.src
      ].filter(Boolean);

      let rawImageUrl = "";
      let normalizedImageUrl = "";
      for (const candidate of sourceValues) {
        const external = isExternalUrl(candidate);
        if (external) {
          rawImageUrl = candidate;
          normalizedImageUrl = external;
          break;
        }
        const unwrapped = unwrapProxyUrl(candidate);
        if (unwrapped) {
          rawImageUrl = unwrapped;
          normalizedImageUrl = unwrapped;
          break;
        }
      }

      const enclosingLink = image.closest("a[href]");
      let rawLinkUrl = "";
      let normalizedLinkUrl = "";
      if (enclosingLink) {
        rawLinkUrl = enclosingLink.getAttribute("href") || enclosingLink.href || "";
        normalizedLinkUrl = isExternalUrl(rawLinkUrl);
        if (!normalizedLinkUrl) {
          // A same-origin redirect wrapper may contain the external target.
          normalizedLinkUrl = unwrapProxyUrl(rawLinkUrl);
          if (normalizedLinkUrl) rawLinkUrl = normalizedLinkUrl;
        }
      }

      const kind = normalizedLinkUrl ? "thumbnail" : "image";
      if (kind === "thumbnail") {
        // A linked image remains selectable even if the image source itself
        // is rewritten to a same-origin proxy or unavailable in the DOM.
        const key = "thumbnail:" + normalizedLinkUrl;
        const occurrence = occurrences.get(key) || 0;
        occurrences.set(key, occurrence + 1);

        let displayUrl = normalizedLinkUrl;
        try { displayUrl = new URL(rawLinkUrl, global.location.href).href; } catch (e) {}

        result.push({
          url: normalizedImageUrl || displayUrl,
          normalizedUrl: normalizedImageUrl,
          occurrence,
          kind,
          linkUrl: displayUrl,
          normalizedLinkUrl,
          image
        });
        continue;
      }

      if (!normalizedImageUrl) continue;

      const key = "image:" + normalizedImageUrl;
      const occurrence = occurrences.get(key) || 0;
      occurrences.set(key, occurrence + 1);

      let displayUrl = normalizedImageUrl;
      try { displayUrl = new URL(rawImageUrl, global.location.href).href; } catch (e) {}

      result.push({
        url: displayUrl,
        normalizedUrl: normalizedImageUrl,
        occurrence,
        kind: "image",
        linkUrl: "",
        normalizedLinkUrl: "",
        image
      });
    }

    return result.map(item => ({
      ...item,
      occurrenceCount: occurrences.get(imageKey(item.kind,item.kind === "thumbnail" ? item.normalizedLinkUrl : item.normalizedUrl))
    }));
  }

  function shortUrl(value, maxLength) {
    const text = String(value || "");
    const max = maxLength || 100;
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  function closeDialog(overlay) {
    if (overlay?.parentNode) overlay.parentNode.removeChild(overlay);
  }

  function openSelectionDialog(postId, images, operation) {
    const old = document.getElementById("drobbek-imgcode-overlay");
    if (old) old.remove();

    const overlay = document.createElement("div");
    overlay.id = "drobbek-imgcode-overlay";
    overlay.className = "dbb-imgcode-overlay";
    overlay.setAttribute("role", "presentation");

    const dialog = document.createElement("section");
    dialog.className = "dbb-imgcode-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "drobbek-imgcode-title");

    const header = document.createElement("header");
    header.className = "dbb-imgcode-header";
    const title = document.createElement("h2");
    title.id = "drobbek-imgcode-title";
    const mode = operation === "remove" ? "remove" : "convert";
    title.textContent = mode === "remove"
      ? "Drobbek – odstranění obrázků"
      : "Drobbek – převod IMG na CODE";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "dbb-imgcode-close";
    close.textContent = "×";
    close.title = "Zavřít";
    close.addEventListener("click", () => closeDialog(overlay));
    header.append(title, close);

    const intro = document.createElement("p");
    intro.className = "dbb-imgcode-intro";
    intro.textContent = mode === "remove"
      ? `Příspěvek #${postId}: vyberte obrázky, které chcete úplně odstranit. U klikacích thumbnailů se odstraní celý blok [url][img][/url], u běžných obrázků celý tag [img].`
      : `Příspěvek #${postId}: vyberte obrázky. Běžné [img] se změní na [code]; klikací thumbnail [url][img][/url] se převede na [code] s cílovou adresou imagehostingu.`;

    const list = document.createElement("div");
    list.className = "dbb-imgcode-list";

    const count = document.createElement("div");
    count.className = "dbb-imgcode-count";

    const updateCount = () => {
      const selectedCount = list.querySelectorAll('input[type="checkbox"]:checked').length;
      count.textContent = `Vybráno: ${selectedCount} / ${images.length}`;
    };

    images.forEach((item, index) => {
      const row = document.createElement("label");
      row.className = "dbb-imgcode-item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(index);
      checkbox.addEventListener("change", updateCount);

      const details = document.createElement("span");
      details.className = "dbb-imgcode-details";
      const heading = document.createElement("span");
      heading.className = "dbb-imgcode-item-title";
      heading.textContent = item.kind === "thumbnail"
        ? `Klikací thumbnail ${index + 1}`
        : `Obrázek ${index + 1}`;
      const link = document.createElement("a");
      const displayUrl = item.kind === "thumbnail" ? item.linkUrl : item.url;
      link.href = displayUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = displayUrl;
      link.textContent = shortUrl(displayUrl, 112);
      link.addEventListener("click", (event) => event.stopPropagation());
      details.append(heading, link);

      if (item.kind === "thumbnail" && item.normalizedUrl) {
        const imageSource = document.createElement("span");
        imageSource.className = "dbb-imgcode-item-source";
        imageSource.textContent = `Obrazový soubor: ${shortUrl(item.url, 112)}`;
        details.appendChild(imageSource);
      }
      row.append(checkbox, details);
      list.appendChild(row);
    });

    const tools = document.createElement("div");
    tools.className = "dbb-imgcode-tools";
    const selectAll = document.createElement("button");
    selectAll.type = "button";
    selectAll.textContent = "Vybrat vše";
    const selectNone = document.createElement("button");
    selectNone.type = "button";
    selectNone.textContent = "Zrušit výběr";
    selectAll.addEventListener("click", () => {
      list.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
      updateCount();
    });
    selectNone.addEventListener("click", () => {
      list.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
      updateCount();
    });
    tools.append(selectAll, selectNone, count);

    const footer = document.createElement("footer");
    footer.className = "dbb-imgcode-footer";
    const note = document.createElement("span");
    note.className = "dbb-imgcode-note";
    note.textContent = mode === "remove"
      ? "Vybrané obrázky budou odstraněny z textu. Editor nic sám neodešle."
      : "Otevře se editor příspěvku. Nic se samo neodešle.";
    const status = document.createElement("span");
    status.className = "dbb-imgcode-status";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Zrušit";
    cancel.addEventListener("click", () => closeDialog(overlay));
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "dbb-imgcode-primary";
    apply.textContent = mode === "remove"
      ? "Připravit odstranění"
      : "Připravit převod";

    apply.addEventListener("click", async () => {
      const selected = Array.from(list.querySelectorAll('input[type="checkbox"]:checked'))
        .map((input) => images[Number(input.value)])
        .filter(Boolean);
      if (!selected.length) {
        status.textContent = "Nejdříve vyberte alespoň jeden obrázek.";
        return;
      }
      if (selected.length > 100) {
        status.textContent = "V jednom kroku lze upravit nejvýše 100 obrázků.";
        return;
      }

      apply.disabled = true;
      status.textContent = "Otevírám editor…";

      const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      const editUrl = new URL("posting.php", global.location.href);
      editUrl.searchParams.set("mode", "editpost");
      editUrl.searchParams.set("p", String(postId));
      editUrl.hash = `drobbek-imgcode=${encodeURIComponent(token)}`;

      try {
        const response = await browser.runtime.sendMessage({
          type: "openImageCodeEdit",
          operation: mode,
          token,
          postId: String(postId),
          editUrl: editUrl.href,
          selectedImages: selected.map((item) => ({
            url: item.normalizedUrl || item.normalizedLinkUrl || item.url,
            occurrence: item.occurrence,
            occurrenceCount: item.occurrenceCount,
            kind: item.kind,
            linkUrl: item.normalizedLinkUrl || item.linkUrl || ""
          }))
        });

        if (!response?.ok) {
          status.textContent = response?.error || "Editor se nepodařilo otevřít.";
          apply.disabled = false;
          return;
        }
        closeDialog(overlay);
      } catch (e) {
        status.textContent = "Chyba při otevírání editoru: " + String(e?.message || e);
        apply.disabled = false;
      }
    });

    footer.append(note, status, cancel, apply);
    dialog.append(header, intro, list, tools, footer);
    overlay.appendChild(dialog);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeDialog(overlay);
    });
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeDialog(overlay);
    });
    document.body.appendChild(overlay);
    updateCount();
    close.focus();
  }

  function install(options) {
    const settings = options && typeof options === "object" ? options : {};
    const enableImgToCode = settings.imgToCode !== false;
    const enableRemoveImages = settings.removeImages !== false;
    if (!enableImgToCode && !enableRemoveImages) return;
    if (!/viewtopic\.php/i.test(global.location.href)) return;
    if (!isModerator(document, global.location.hostname)) return;

    for (const body of getPostBodies(document)) {
      if (body.dataset.drobbekImgCodeDone) continue;
      const images = getImageCandidates(body);
      if (!images.length) continue;

      const postId = findPostId(body);
      if (!postId) continue;

      const controls = document.createElement("div");
      controls.className = "dbb-imgcode-controls";

      if (enableImgToCode) {
        const convertButton = document.createElement("button");
        convertButton.type = "button";
        convertButton.className = "dbb-imgcode-button";
        convertButton.textContent = "IMG → CODE";
        convertButton.title = "Převést vybrané obrázky a klikací thumbnail odkazy na CODE";
        convertButton.addEventListener("click", () => openSelectionDialog(postId, images, "convert"));
        controls.appendChild(convertButton);
      }

      if (enableRemoveImages) {
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "dbb-imgcode-button dbb-imgcode-remove-button";
        removeButton.textContent = "ODSTRANIT OBRÁZKY";
        removeButton.title = "Úplně odstranit vybrané obrázky včetně BBCode tagů";
        removeButton.addEventListener("click", () => openSelectionDialog(postId, images, "remove"));
        controls.appendChild(removeButton);
      }

      // Keep both controls inside .postbody, which is a <td> on classic
      // phpBB2/Warforum. This avoids creating an anonymous table cell.
      body.insertBefore(controls, body.firstChild);
      body.dataset.drobbekImgCodeDone = "1";
    }
  }

  function findMessageTextarea() {
    return document.querySelector('textarea[name="message"], textarea#message, textarea[name="input"]');
  }

  function waitForMessageTextarea(timeoutMs) {
    const existing = findMessageTextarea();
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve) => {
      const timeout = Number(timeoutMs) || 8000;
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearTimeout(timer);
        resolve(value);
      };
      const observer = new MutationObserver(() => {
        const textarea = findMessageTextarea();
        if (textarea) finish(textarea);
      });
      const timer = setTimeout(() => finish(null), timeout);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    });
  }

  function showEditorNotice(text, warning) {
    let notice = document.getElementById("drobbek-imgcode-editor-notice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "drobbek-imgcode-editor-notice";
      notice.className = "dbb-imgcode-editor-notice";
      const textarea = findMessageTextarea();
      const target = textarea?.closest("form") || textarea?.parentElement || document.body;
      target.insertBefore(notice, target.firstChild);
    }
    notice.classList.toggle("dbb-imgcode-warning", !!warning);
    notice.textContent = text;
  }

  function applyEditorResult(textarea, result, operation) {
    textarea.value = result.text;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    textarea.focus();
    textarea.scrollIntoView({ block: "center" });
    showEditorNotice(
      operation === "remove"
        ? `Drobbek: Připraveno úplné odstranění ${result.changed} vybraných obrázků/thumbnailů včetně BBCode tagů. Zkontrolujte obsah a příspěvek odešlete ručně.`
        : `Drobbek: Připraven převod ${result.changed} vybraných obrázků/thumbnailů na [code]. Zkontrolujte obsah a příspěvek odešlete ručně.`,
      false
    );
  }

  function openSourceSelectionDialog(textarea, pending) {
    const source = textarea.value;
    const entries = collectImageTags(source,global.location.href);
    const operation = pending.operation === "remove" ? "remove" : "convert";
    if (!entries.length) {
      showEditorNotice("Drobbek: Ve zdrojovém textu nebyl nalezen žádný celý podporovaný obrázkový BBCode tag. Text nebyl změněn.",true);
      return;
    }
    const initial = replaceSelectedImageTags(source,pending.selectedImages,global.location.href,operation);
    const preselected = new Set(initial.matchedIndices || []);
    document.getElementById("drobbek-imgcode-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.id = "drobbek-imgcode-overlay";
    overlay.className = "dbb-imgcode-overlay";
    const dialog = document.createElement("section");
    dialog.className = "dbb-imgcode-dialog";
    dialog.setAttribute("role","dialog");
    dialog.setAttribute("aria-modal","true");
    const header = document.createElement("header");header.className = "dbb-imgcode-header";
    const title = document.createElement("h2");title.id = "drobbek-source-title";
    title.textContent = "Drobbek – výběr původních BBCode tagů";
    dialog.setAttribute("aria-labelledby",title.id);
    const close = document.createElement("button");close.type="button";close.className="dbb-imgcode-close";close.textContent="×";
    close.setAttribute("aria-label","Zavřít");
    close.addEventListener("click",()=>closeDialog(overlay));header.append(title,close);
    const intro = document.createElement("p");intro.className = "dbb-imgcode-intro";
    intro.textContent = "Zobrazená adresa některého obrázku neodpovídá původnímu BBCode (např. náhradní obrázek hostingu). Vyberte správné původní tagy podle adresy a řádku. Nic se neodstraní bez potvrzení.";
    const requested = document.createElement("div");requested.className="dbb-imgcode-intro";
    requested.style.maxHeight="100px";requested.style.overflow="auto";requested.style.flexShrink="0";
    const requestedLabel = document.createElement("strong");requestedLabel.textContent="Původní výběr ze zobrazeného příspěvku:";
    requested.appendChild(requestedLabel);
    for(const item of pending.selectedImages || []){
      const line=document.createElement("div");line.className="dbb-imgcode-item-source";
      line.textContent=String(item.kind==="thumbnail"?item.linkUrl:item.url);requested.appendChild(line);
    }
    const list = document.createElement("div");list.className="dbb-imgcode-list";
    const count = document.createElement("div");count.className="dbb-imgcode-count";
    function updateCount(){
      count.textContent=`Vybráno: ${list.querySelectorAll('input[type="checkbox"]:checked').length} / ${entries.length}`;
    }
    // Linear line-number scan, preserving actual editor row numbers.
    let lineNo = 1, cursor = 0;
    for(const entry of entries){
      for(;cursor<entry.start;cursor++)if(source.charCodeAt(cursor)===10)lineNo++;
      const row=document.createElement("label");row.className="dbb-imgcode-item";
      const box=document.createElement("input");box.type="checkbox";box.value=String(entry.index);
      box.checked=preselected.has(entry.index);box.addEventListener("change",updateCount);
      const details=document.createElement("span");details.className="dbb-imgcode-details";
      const heading=document.createElement("span");heading.className="dbb-imgcode-item-title";
      heading.textContent=`Řádek ${lineNo}: ${entry.kind==="thumbnail"?"Klikací thumbnail":"Obrázek"}${box.checked?" (spárováno)":""}`;
      details.appendChild(heading);
      if(entry.kind==="thumbnail"){
        const link=document.createElement("span");link.className="dbb-imgcode-item-source";link.textContent="Cílový odkaz: "+entry.rawLinkUrl;details.appendChild(link);
      }
      const image=document.createElement("span");image.className="dbb-imgcode-item-source";image.textContent=entry.rawImageUrl;details.appendChild(image);
      row.append(box,details);list.appendChild(row);
    }
    const footer=document.createElement("footer");footer.className="dbb-imgcode-footer";
    const status=document.createElement("span");status.className="dbb-imgcode-status";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Zrušit";cancel.addEventListener("click",()=>closeDialog(overlay));
    const apply=document.createElement("button");apply.type="button";apply.className="dbb-imgcode-primary";
    apply.textContent=operation==="remove"?"Odstranit vybrané tagy":"Převést vybrané tagy";
    apply.addEventListener("click",()=>{
      const selected=Array.from(list.querySelectorAll('input[type="checkbox"]:checked'),box=>Number(box.value));
      if(!selected.length || selected.length>100){status.textContent="Vyberte 1 až 100 původních tagů.";return;}
      if(textarea.value!==source){status.textContent="Text se mezitím změnil. Zavřete výběr a otevřete jej znovu.";return;}
      const result=replaceSourceImageTags(source,entries,selected,operation);
      if(!result.ok){status.textContent="Vybrané tagy se nepodařilo bezpečně upravit.";return;}
      closeDialog(overlay);applyEditorResult(textarea,result,operation);
    });
    footer.append(count,status,cancel,apply);dialog.append(header,intro,requested,list,footer);overlay.appendChild(dialog);
    overlay.addEventListener("click",e=>{if(e.target===overlay)closeDialog(overlay)});
    overlay.addEventListener("keydown",e=>{if(e.key==="Escape")closeDialog(overlay)});
    document.body.appendChild(overlay);updateCount();close.focus();
  }

  async function applyPendingEdit() {
    if (!/posting\.php/i.test(global.location.pathname)) return;
    const pageUrl = new URL(global.location.href);
    if (pageUrl.searchParams.get("mode") !== "editpost") return;

    const hashParams = new URLSearchParams(pageUrl.hash.replace(/^#/, ""));
    const token = hashParams.get("drobbek-imgcode");
    if (!token) return;

    const textarea = await waitForMessageTextarea(8000);
    if (!textarea) return;

    let response;
    try {
      response = await browser.runtime.sendMessage({ type: "consumeImageCodeEdit", token });
    } catch (e) {
      showEditorNotice("Drobbek: Předání vybraných obrázků se nezdařilo. Text příspěvku nebyl změněn.", true);
      return;
    }

    if (!response?.ok || !response.pending) {
      showEditorNotice("Drobbek: Připravená úprava nebyla nalezena nebo již vypršela. Text příspěvku nebyl změněn.", true);
      return;
    }

    const operation = response.pending.operation === "remove" ? "remove" : "convert";
    const result = replaceSelectedImageTags(
      textarea.value,
      response.pending.selectedImages,
      global.location.href,
      operation
    );

    if (!result.ok) {
      showEditorNotice(
        `Drobbek: Nepodařilo se spárovat všechny vybrané obrázky (${result.changed} z ${result.changed + result.missing}). Text příspěvku nebyl změněn. Zkontrolujte původní tagy.`,
        true
      );
      const notice = document.getElementById("drobbek-imgcode-editor-notice");
      const button = document.createElement("button");
      button.type="button";button.textContent="Vybrat původní tagy";button.style.marginLeft="8px";
      button.addEventListener("click",()=>openSourceSelectionDialog(textarea,response.pending));
      notice?.appendChild(button);
      openSourceSelectionDialog(textarea,response.pending);
      return;
    }

    applyEditorResult(textarea,result,operation);
  }

  const api = {
    isModerator,
    install,
    applyPendingEdit,
    normalizeImageUrl,
    collectImageTags,
    replaceSourceImageTags,
    replaceSelectedImageTags
  };

  global.DrobbekModerator = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
