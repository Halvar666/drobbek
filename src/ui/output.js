const $=(id)=>document.getElementById(id);
const status=document.getElementById("status");

function setStatus(t){ if(status) status.textContent=t||""; }

async function init(){
  const qs = new URL(location.href).searchParams;
  const key = qs.get("key");
  if (!key) { setStatus("Chybí klíč."); return; }
  const got = await browser.storage.local.get("openTextPayloads");
  const map = got.openTextPayloads || {};
  const payload = map[key];
  const ta = document.getElementById("out") || document.querySelector("textarea");
  if (!payload) { setStatus("Výstup už není k dispozici (vypršel)."); return; }
  if (ta) ta.value = payload.text || "";
  setStatus(payload.title || "");
  delete map[key];
  await browser.storage.local.set({openTextPayloads: map});
}

document.getElementById("copy")?.addEventListener("click", async ()=>{
  const ta = document.getElementById("out") || document.querySelector("textarea");
  const text = ta ? (ta.value||"") : "";
  let ok=false;
  try { await navigator.clipboard.writeText(text); ok=true; } catch(e) {}
  setStatus(ok ? "Zkopírováno." : "Nelze kopírovat.");
  setTimeout(()=>setStatus(""), 1200);
});

init();
