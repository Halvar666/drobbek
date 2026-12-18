/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
(function (global) {
  "use strict";
  const PREFIX = "drobbekDraftV1:";
  const TTL = 30 * 24 * 60 * 60 * 1000;
  const MAX_TEXT = 250000;
  const MAX_SUBJECT = 4000;
  const clean = s => String(s || "").trim();
  const id = s => /^\d{1,20}$/.test(s || "") && /[1-9]/.test(s) ? s.replace(/^0+/, "") : "";
  const equal = (a,b) => a && b && a.body === b.body && a.subject === b.subject;
  const useful = value => Boolean(value.body.trim() || value.subject?.trim());
  const clock = time => new Date(time).toLocaleString("cs-CZ", {dateStyle:"short", timeStyle:"medium"});

  function account(doc, origin) {
    // The local archive uses "Odhlášení [ nick ]" in a phpBB2 login link.
    for (const a of doc.querySelectorAll(".topnav a[href], a.topnav[href], #navbar a[href], .navbar a[href], #page-header a[href]")) {
      let u;
      try { u = new URL(a.getAttribute("href"), doc.baseURI); } catch { continue; }
      if (u.origin !== origin || !/\/login\.php$/i.test(u.pathname) || !u.searchParams.has("logout")) continue;
      const match = clean(a.textContent).match(/\[\s*([^\]]+?)\s*\]\s*$/);
      if (match && clean(match[1]).length <= 128) return clean(match[1]).normalize("NFC");
    }
    const name = clean(doc.querySelector("#page-header .logged-in-username, #navbar .logged-in-username, #username_logged_in .username, #username_logged_in .username-coloured")?.textContent);
    return name && name.length <= 128 ? name.normalize("NFC") : "";
  }

  function identify(ta, href) {
    if (!ta || !/^(message|input)$/i.test(ta.name || "") || ta.disabled || ta.readOnly) return null;
    const form = ta.form;
    if (!form) return null;
    const doc = ta.ownerDocument;
    let url, action;
    try {
      url = new URL(href);
      action = new URL(form.getAttribute("action") || href, doc.baseURI);
    } catch { return null; }
    if (!/^https?:$/.test(url.protocol) || action.origin !== url.origin ||
        !/\/posting\.php$/i.test(action.pathname) ||
        !/^(posting|viewtopic)\.php$/i.test(url.pathname.split("/").pop()) ||
        String(form.method).toLowerCase() !== "post") return null;
    const field = name => clean(form.querySelector('input[type="hidden"][name="' + name + '"]')?.value);
    const fieldId = (name, alias) => {
      const provided = [field(name), field(alias), url.searchParams.get(name), url.searchParams.get(alias),
        action.searchParams.get(name), action.searchParams.get(alias)].filter(Boolean);
      const values = provided.map(id);
      // Do not guess if the form and URL disagree about the target.
      return values.length && values.every(v => v && v === values[0]) ? values[0] : "";
    };
    const mode = (field("mode") || url.searchParams.get("mode") || action.searchParams.get("mode") || "").toLowerCase();
    let kind, target;
    if (/\/viewtopic\.php$/i.test(url.pathname)) {
      if (mode !== "reply") return null;
      kind = "reply"; target = fieldId("t", "topic_id");
    } else if (mode === "reply" || mode === "quote") {
      target = fieldId("t", "topic_id");
      kind = target ? "reply" : "quote";
      if (!target && (mode === "quote" || url.searchParams.get("mode") === "quote")) target = fieldId("p", "post_id");
    } else if (mode === "editpost") {
      kind = "edit"; target = fieldId("p", "post_id");
    } else if (mode === "newtopic") {
      kind = "new"; target = fieldId("f", "forum_id");
    } else return null;
    if (!target) return null;
    const user = account(doc, url.origin);
    if (!user) return null; // No drafts for guests or unidentified accounts.
    const scope = PREFIX + encodeURIComponent(JSON.stringify([url.origin, user, kind, target])) + ":";
    const subject = form.querySelector('input[name="subject"]:not([type="hidden"])');
    return {scope, form, subject, kind, target, origin:url.origin, user};
  }

  function valid(record, now = Date.now()) {
    return record && typeof record.body === "string" && record.body.length <= MAX_TEXT &&
      (record.subject === null || typeof record.subject === "string" && record.subject.length <= MAX_SUBJECT) &&
      Number.isFinite(record.updatedAt) && record.updatedAt > now - TTL && record.updatedAt <= now + 60000;
  }
  function allDrafts(storage, scope, now = Date.now()) {
    return Object.entries(storage).filter(([key, record]) => key.startsWith(scope) && valid(record, now))
      .sort((a,b) => b[1].updatedAt - a[1].updatedAt);
  }

  function attach(ta, context) {
    const {scope, form, subject} = context;
    const doc = ta.ownerDocument;
    const win = doc.defaultView;
    const storage = browser.storage.local;
    // Each independently-opened editor owns a unique record. Restoring from a
    // different tab never grants permission to overwrite that tab's copy.
    const freshKey = () => scope + Array.from(global.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("");
    let key = freshKey();
    let stopped = false, timer = null, interval = null, maxWait = null, saved = null, own = false;
    let last = snapshot(), observed = last, clearGeneration = 0, writeQueue = Promise.resolve();
    let records = new Map(), selected = "", loaded = false;
    const touched = new Set();
    const baseline = last;
    function snapshot() {
      return {body: ta.value, subject: subject ? subject.value : null};
    }
    const bar = doc.createElement("div");
    bar.className = "dbb-drafts";
    const status = doc.createElement("span");
    status.className = "dbb-drafts-status";
    status.setAttribute("role", "status");
    const picker = doc.createElement("select");
    picker.className = "dbb-drafts-picker";
    picker.setAttribute("aria-label", "Uložené koncepty");
    const button = (label, fn) => {
      const b = doc.createElement("button");
      b.type = "button"; b.textContent = label;
      b.addEventListener("click", fn);
      return b;
    };
    function say(text, error = false) {
      status.textContent = text;
      status.classList.toggle("dbb-drafts-error", error);
    }
    function render() {
      const previous = selected;
      const items = [...records.entries()].filter(([,r]) => valid(r))
        .sort((a,b) => b[1].updatedAt - a[1].updatedAt);
      picker.replaceChildren();
      for (const [k,r] of items) {
        const opt = doc.createElement("option");
        opt.value = k;
        opt.textContent = clock(r.updatedAt) + " · " + r.body.length + " znaků" +
          (k === key ? " · toto okno" : "") + (r.subject ? " · " + r.subject.slice(0, 60) : "");
        picker.appendChild(opt);
      }
      selected = items.some(([k]) => k === previous) ? previous : items[0]?.[0] || "";
      picker.value = selected;
      picker.hidden = restore.hidden = discard.hidden = !items.length;
      restore.disabled = discard.disabled = !loaded || !selected;
      saveNow.disabled = !loaded;
    }
    picker.addEventListener("change", () => { selected = picker.value; });
    const restore = button("Obnovit", async () => {
      const record = records.get(selected);
      if (!valid(record) || stopped) return;
      const current = snapshot();
      // When the full editor has a subject but a quick-reply draft has not,
      // restoring the quick reply must not erase the existing subject.
      const target = {body:record.body, subject:subject && record.subject !== null ? record.subject : current.subject};
      if (equal(current,target)) { say("Drobbek: text už odpovídá konceptu."); return; }
      if (!win.confirm("Drobbek: Obnovit vybraný koncept a nahradit text v tomto editoru?")) return;
      // Preserve current (possibly unsaved) work before replacing it.
      if (!equal(current, baseline) && useful(current)) {
        if (!await flush(true)) return;
        if (!equal(current,snapshot())) { say("Text se během obnovy změnil. Zkus obnovu znovu.", true); return; }
      }
      await writeQueue;
      if (stopped || !equal(current,snapshot())) return;
      clearTimeout(timer);
      // A restored copy starts a fresh record on the next change, leaving
      // the original copy available for another tab. Do not write duplicates
      // merely because the user restored an existing draft.
      key = freshKey(); own = false; saved = null;
      ta.value = target.body;
      if (subject && record.subject !== null) subject.value = target.subject;
      last = observed = snapshot();
      ta.dispatchEvent(new win.Event("input", {bubbles:true}));
      if (subject) subject.dispatchEvent(new win.Event("input", {bubbles:true}));
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      render(); say("Drobbek: koncept obnoven.");
    });
    const discard = button("Zahodit kopii", async () => {
      const chosen = selected;
      if (!chosen || stopped || !win.confirm("Drobbek: Smazat vybraný uložený koncept? Text v editoru zůstane.")) return;
      try {
        if (chosen === key) {
          clearGeneration++;
          clearTimeout(timer);
          last = observed = snapshot();
          await writeQueue;
        }
        await storage.remove(chosen);
        records.delete(chosen);
        if (chosen === key) { own = false; saved = null; }
        render(); say("Drobbek: uložená kopie smazána.");
      } catch { say("Drobbek: kopii se nepodařilo smazat.", true); }
    });
    const saveNow = button("Uložit koncept", () => { void flush(true); });
    bar.append(status, picker, restore, discard, saveNow);
    ta.insertAdjacentElement("beforebegin", bar);
    say("Drobbek: načítání konceptů…");
    render();

    function flush(force = false) {
      clearTimeout(timer);
      if (stopped) return Promise.resolve(false);
      const value = snapshot();
      observed = value;
      // Empty newly composed messages do not erase the last useful version.
      if (!useful(value)) {
        say("Drobbek: prázdný koncept se neukládá.");
        return Promise.resolve(true);
      }
      if (!force && !flush.busy && equal(value,last)) return Promise.resolve(true);
      if (value.body.length > MAX_TEXT || (value.subject?.length || 0) > MAX_SUBJECT) {
        say("Drobbek: koncept přesahuje limit 250 000 znaků textu / 4 000 znaků předmětu. Předchozí kopie zůstala.", true);
        return Promise.resolve(false);
      }
      const generation = clearGeneration, writeKey = key;
      // Call storage.set synchronously for the first write, especially during
      // pagehide. Serialize in-flight writes so old copies cannot win a race.
      const write = async () => {
        if (stopped || generation !== clearGeneration) return false;
        if (!force && equal(value,last)) return true;
        const record = {...value, updatedAt:Date.now()};
        try {
          await storage.set({[writeKey]:record});
          if (stopped || generation !== clearGeneration || key !== writeKey) return false;
          saved = record; own = true; last = value;
          records.set(writeKey,record); loaded = true;
          render(); say("Drobbek: koncept uložen " + clock(record.updatedAt) + ".");
          return true;
        } catch {
          say("Drobbek: koncept se nepodařilo uložit. Předchozí kopie zůstala.", true);
          return false;
        }
      };
      if (!flush.busy) {
        flush.busy = true;
        const current = write().finally(() => { if (writeQueue === current) flush.busy = false; });
        writeQueue = current;
      } else {
        writeQueue = writeQueue.then(write);
        const queued = writeQueue;
        void queued.finally(() => { if (writeQueue === queued) flush.busy = false; });
      }
      return writeQueue;
    }
    function observe() {
      if (stopped) return;
      const value = snapshot();
      if (equal(value,observed)) return;
      observed = value;
      say("Drobbek: ukládání konceptu…");
      clearTimeout(timer);
      timer = win.setTimeout(() => { void flush(); }, 400);
    }
    const onInput = () => observe();
    const onFlush = () => { void flush(); };
    const onVisibility = () => { if (doc.visibilityState === "hidden") onFlush(); };
    const onClick = () => win.setTimeout(observe, 0);
    function onStorage(changes, area) {
      if (area !== "local" || stopped) return;
      if (changes.post?.newValue?.autoDrafts === false) { stop(); return; }
      let changed = false;
      for (const [k,c] of Object.entries(changes)) {
        if (!k.startsWith(scope)) continue;
        if (!loaded) touched.add(k);
        if (valid(c.newValue)) records.set(k,c.newValue);
        else {
          records.delete(k);
          if (k === key && own) {
            clearGeneration++; clearTimeout(timer); own = false; saved = null;
            last = observed = snapshot();
          }
        }
        changed = true;
      }
      if (changed) render();
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer); win.clearInterval(interval); win.clearInterval(maxWait);
      browser.storage.onChanged.removeListener(onStorage);
      ta.removeEventListener("input",onInput); ta.removeEventListener("change",onInput); ta.removeEventListener("blur",onFlush);
      subject?.removeEventListener("input",onInput); subject?.removeEventListener("change",onInput);
      subject?.removeEventListener("blur",onFlush);
      form.removeEventListener("click",onClick); form.removeEventListener("reset",onClick);
      form.removeEventListener("submit",onFlush,true);
      win.removeEventListener("pagehide",onFlush); doc.removeEventListener("visibilitychange",onVisibility);
      bar.remove();
    }
    ta.addEventListener("input",onInput); ta.addEventListener("change",onInput); ta.addEventListener("blur",onFlush);
    subject?.addEventListener("input",onInput); subject?.addEventListener("change",onInput); subject?.addEventListener("blur",onFlush);
    form.addEventListener("click",onClick); form.addEventListener("reset",onClick);
    form.addEventListener("submit",onFlush,true);
    win.addEventListener("pagehide",onFlush); doc.addEventListener("visibilitychange",onVisibility);
    // Some original phpBB/WMT toolbars modify .value without input events.
    interval = win.setInterval(observe, 1000);
    // Continuous typing must also be checkpointed, rather than waiting for
    // an indefinitely postponed debounce.
    maxWait = win.setInterval(() => {
      const value = snapshot();
      if (!equal(value,last) && useful(value) && !flush.busy) void flush();
    }, 2000);
    browser.storage.onChanged.addListener(onStorage);
    void (async () => {
      try {
        const all = await storage.get(null);
        if (stopped) return;
        for (const [k,r] of allDrafts(all,scope)) if (!touched.has(k) && !records.has(k)) records.set(k,r);
        loaded = true; render();
        if (!saved) say(records.size ? "Drobbek: nalezen uložený koncept. Obnov jej podle potřeby." : "Drobbek: automatické ukládání konceptů zapnuto.");
        // Expire only old well-formed draft records, never other settings.
        const old = Object.entries(all).filter(([k,r]) => k.startsWith(PREFIX) && Number.isFinite(r?.updatedAt) && r.updatedAt <= Date.now()-TTL);
        if (old.length) {
          const fresh = await storage.get(old.map(([k]) => k));
          const expired = old.map(([k]) => k).filter(k => Number.isFinite(fresh[k]?.updatedAt) && fresh[k].updatedAt <= Date.now()-TTL);
          if (expired.length) await storage.remove(expired);
        }
      } catch {
        if (!stopped) { loaded = true; render(); say("Drobbek: uložené koncepty se nepodařilo načíst.", true); }
      }
    })();
    return {stop, flush, get key(){ return key; }};
  }
  function install(ta, href = global.location.href) {
    if (browser.extension?.inIncognitoContext) return null;
    const context = identify(ta,href);
    if (!context || ta.dataset.drobbekDraftReady) return null;
    ta.dataset.drobbekDraftReady = "1";
    return attach(ta,context);
  }
  global.DrobbekDrafts = {install, identify, account, allDrafts, PREFIX, TTL};
})(globalThis);
