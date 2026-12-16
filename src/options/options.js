const $ = (id)=>document.getElementById(id);

let state = null;
function checkboxIds() {
  return ["resizeTextarea","predefinedMsg","insertAtCursor","livePreview","internalCheck","lineNumbers","quickMsgSmiles","quickMsgBBtags","searchNreplace","clickableNicks","hideAvatars","hideRanks","hideSign","hideDetails","modcpEdit","quickQuote","modImgCode","modRemoveImages"];
}
function refreshTplList() {
  const list = $("tplList");
  list.innerHTML = "";
  (state.predefined.data||[]).forEach((t, i)=>{
    const opt=document.createElement("option");
    opt.value=String(i);
    opt.textContent=t.title || ("Šablona "+(i+1));
    list.appendChild(opt);
  });
  if (list.options.length) list.selectedIndex = 0;
  loadSelectedTpl();
}
function loadSelectedTpl() {
  const idx = Number($("tplList").value);
  const t = state.predefined.data[idx];
  $("tplTitle").value = t?.title || "";
  $("tplText").value = t?.text || "";
}
$("tplList").addEventListener("change", loadSelectedTpl);

$("addTpl").addEventListener("click", ()=>{
  state.predefined.data.push({title:$("tplTitle").value || "Nová šablona", text:$("tplText").value || ""});
  refreshTplList();
});
$("saveTpl").addEventListener("click", ()=>{
  const idx = Number($("tplList").value);
  if (Number.isNaN(idx)) return;
  state.predefined.data[idx] = {title:$("tplTitle").value || "Šablona", text:$("tplText").value || ""};
  refreshTplList();
  $("tplList").value=String(idx);
});
$("removeTpl").addEventListener("click", ()=>{
  const idx = Number($("tplList").value);
  if (Number.isNaN(idx)) return;
  state.predefined.data.splice(idx,1);
  refreshTplList();
});
function swap(i,j){
  const a=state.predefined.data;
  if (i<0||j<0||i>=a.length||j>=a.length) return;
  [a[i],a[j]]=[a[j],a[i]];
}
$("moveUp").addEventListener("click", ()=>{
  const idx = Number($("tplList").value);
  swap(idx, idx-1);
  refreshTplList();
  $("tplList").value=String(Math.max(0, idx-1));
});
$("moveDown").addEventListener("click", ()=>{
  const idx = Number($("tplList").value);
  swap(idx, idx+1);
  refreshTplList();
  $("tplList").value=String(Math.min(state.predefined.data.length-1, idx+1));
});

$("saveAll").addEventListener("click", async ()=>{
  // collect checkboxes
  const post = {...state.post};
  const view = {...state.view};
  const mod = {...state.mod};
  post.resizeTextarea = $("resizeTextarea").checked;
  post.predefinedMsg = $("predefinedMsg").checked;
  post.insertAtCursor = $("insertAtCursor").checked;
  post.livePreview = $("livePreview").checked;
  post.internalCheck = $("internalCheck").checked;
  post.lineNumbers = $("lineNumbers").checked;
  post.quickMsgSmiles = $("quickMsgSmiles").checked;
  post.quickMsgBBtags = $("quickMsgBBtags").checked;
  post.searchNreplace = $("searchNreplace").checked;
  post.clickableNicks = $("clickableNicks").checked;
  post.quickQuote = $("quickQuote").checked;

  view.hideAvatars = $("hideAvatars").checked;
  view.hideRanks = $("hideRanks").checked;
  view.hideSign = $("hideSign").checked;
  view.hideDetails = $("hideDetails").checked;
  view.modcpEdit = $("modcpEdit").checked;

  mod.imgToCode = $("modImgCode").checked;
  mod.removeImages = $("modRemoveImages").checked;

  const lists = {whitelist: $("whitelist").value || "", blacklist: $("blacklist").value || ""};
  await browser.runtime.sendMessage({type:"setSettings", data:{post, view, mod, lists, predefined: state.predefined}});
  $("status").textContent = "Uloženo.";
  setTimeout(()=>$("status").textContent="", 1500);
});

async function init() {
  state = await browser.runtime.sendMessage({type:"getSettings"});
  // set checkbox values
  $("resizeTextarea").checked = !!state.post.resizeTextarea;
  $("predefinedMsg").checked = !!state.post.predefinedMsg;
  $("insertAtCursor").checked = !!state.post.insertAtCursor;
  $("livePreview").checked = !!state.post.livePreview;
  $("internalCheck").checked = !!state.post.internalCheck;
  $("lineNumbers").checked = state.post.lineNumbers !== false;
  $("quickMsgSmiles").checked = !!state.post.quickMsgSmiles;
  $("quickMsgBBtags").checked = !!state.post.quickMsgBBtags;
  $("searchNreplace").checked = !!state.post.searchNreplace;
  $("clickableNicks").checked = !!state.post.clickableNicks;
  $("quickQuote").checked = !!state.post.quickQuote;

  $("hideAvatars").checked = !!state.view.hideAvatars;
  $("hideRanks").checked = !!state.view.hideRanks;
  $("hideSign").checked = !!state.view.hideSign;
  $("hideDetails").checked = !!state.view.hideDetails;
  $("modcpEdit").checked = !!state.view.modcpEdit;

  $("modImgCode").checked = state.mod.imgToCode !== false;
  $("modRemoveImages").checked = state.mod.removeImages !== false;

  $("whitelist").value = state.lists.whitelist || "";
  $("blacklist").value = state.lists.blacklist || "";

  refreshTplList();
}
init();
