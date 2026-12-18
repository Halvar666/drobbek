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
  document.getElementById("releaseTitle").textContent = DrobbekVersion.title();
  document.title = DrobbekVersion.title();
  const settings = await browser.runtime.sendMessage({type:"getSettings"});
  // view toggles
  hideAvatars.checked = !!settings.view.hideAvatars;
  hideRanks.checked = !!settings.view.hideRanks;
  hideSign.checked = !!settings.view.hideSign;
  hideDetails.checked = !!settings.view.hideDetails;
  showFilters(await send({type:"getFilter"}));

  // templates
  const t = settings.predefined?.data || [];
  templates.replaceChildren();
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

const authorRow = document.getElementById("authorRow");
const authorSelect = document.getElementById("authorSelect");
const authorMode = document.getElementById("authorMode");
const clearFilters = document.getElementById("clearFilters");
const filterStatus = document.getElementById("filterStatus");
let lastFilter = null;

function showFilters(current){
  lastFilter = current;
  filter.disabled = !current?.ok;
  authorRow.hidden = !current?.ok || !current.authors?.length;
  clearFilters.hidden = !current?.ok || (!current.author && current.filter === "all");
  if (!current?.ok) return;
  filter.value = current.filter;
  authorSelect.replaceChildren();
  function addAuthor(value,label){
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    authorSelect.appendChild(option);
  }
  addAuthor("", "Všichni autoři");
  for (const {name,count} of current.authors || []) addAuthor(name, name+" ("+count+")");
  authorSelect.value = current.author?.name || "";
  authorMode.value = current.author?.mode || "only";
  authorMode.disabled = !current.author;
  authorSelect.disabled = clearFilters.disabled = false;
  filterStatus.textContent = `Zobrazeno ${current.visible} z ${current.total}`;
}

async function changeFilters(reset){
  const author = !reset && authorSelect.value
    ? {name:authorSelect.value,mode:authorMode.value} : null;
  filter.disabled = authorSelect.disabled = authorMode.disabled = clearFilters.disabled = true;
  const result = await send({type:"setFilter",filter:reset ? "all" : filter.value,author});
  if (result?.ok) showFilters(result);
  else {
    showFilters(lastFilter);
    filterStatus.textContent = result?.error || "Filtr se nepodařilo použít.";
  }
}
for (const control of [filter,authorSelect,authorMode]){
  control.addEventListener("change",()=>changeFilters(false));
}
clearFilters.addEventListener("click",()=>changeFilters(true));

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
