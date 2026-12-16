async function activeTab() {
  const [tab] = await browser.tabs.query({active:true, currentWindow:true});
  return tab;
}
async function send(msg) {
  const tab = await activeTab();
  if (!tab?.id) return;
  try { return await browser.tabs.sendMessage(tab.id, msg); } catch(e) { return null; }
}
async function load() {
  const settings = await browser.runtime.sendMessage({type:"getSettings"});
  // view toggles
  hideAvatars.checked = !!settings.view.hideAvatars;
  hideRanks.checked = !!settings.view.hideRanks;
  hideSign.checked = !!settings.view.hideSign;
  hideDetails.checked = !!settings.view.hideDetails;
  const current = await send({type:"getFilter"});
  if (current?.ok){
    filter.value = current.filter;
    document.getElementById("filterStatus").textContent = `Zobrazeno ${current.visible} z ${current.total}`;
  } else {
    filter.disabled = true;
  }

  // templates
  const t = settings.predefined?.data || [];
  templates.innerHTML = "";
  if (t.length === 0) {
    const opt=document.createElement("option");
    opt.value=""; opt.textContent="(žádné)";
    templates.appendChild(opt);
  } else {
    t.forEach((x, i)=>{
      const opt=document.createElement("option");
      opt.value=String(i);
      opt.textContent=x.title || ("Šablona "+(i+1));
      templates.appendChild(opt);
    });
  }
}
openOptions.addEventListener("click", ()=>browser.runtime.sendMessage({type:"openOptions"}));

applyView.addEventListener("click", async ()=>{
  const settings = await browser.runtime.sendMessage({type:"getSettings"});
  settings.view.hideAvatars = hideAvatars.checked;
  settings.view.hideRanks = hideRanks.checked;
  settings.view.hideSign = hideSign.checked;
  settings.view.hideDetails = hideDetails.checked;
  await browser.runtime.sendMessage({type:"setSettings", data:{view: settings.view}});
  await send({type:"applyView"});
});

filter.addEventListener("change", async ()=>{
  const result = await send({type:"setFilter", filter: filter.value});
  const status = document.getElementById("filterStatus");
  if (result?.ok){
    filter.value = result.filter;
    status.textContent = `Zobrazeno ${result.visible} z ${result.total}`;
  } else {
    filter.value = result?.filter || "all";
    status.textContent = result?.error || "Filtr se nepodařilo použít.";
  }
});

harvest.addEventListener("click", async ()=>{
  await send({type:"harvestTopics"});
});

insertTemplate.addEventListener("click", async ()=>{
  const idx = templates.value;
  if (!idx) return;
  await send({type:"insertTemplate", index: Number(idx)});
});

copyTemplate.addEventListener("click", async ()=>{
  const idx = templates.value;
  if (!idx) return;
  const res = await send({type:"getTemplate", index: Number(idx)});
  if (res?.text) {
    await navigator.clipboard.writeText(res.text);
  }
});

load();
