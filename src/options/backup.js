// SPDX-License-Identifier: MPL-2.0
(()=>{
const db=browser.storage.local, undo="drobbekBackupUndo1", prefix="drobbekDraftV1:";
const groups=["post","view","lists","mod","predefined"];
const extra=["textareaSizes","drobbekTplHeader","drobbekTplRow"];
const keys=[...groups,...extra], json=JSON.stringify;
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const check=x=>{if(!x)throw Error("Neplatná nebo nekompatibilní záloha.")};
const str=x=>typeof x==="string";
function migrate(data,base){
  // Schema 1 backups from b3a6/b3a7 predate the optional link-name setting.
  if(obj(data?.view)&&!Object.hasOwn(data.view,"internalLinkNames"))
    data.view.internalLinkNames=base.view.internalLinkNames;
  return data;
}
function validate(data,base){
  check(obj(data)&&Object.keys(data).every(k=>keys.includes(k)));
  for(const g of groups){
    const part=data[g];
    check(obj(part));
    for(const k of Object.keys(base[g]))check(Object.hasOwn(part,k));
    for(const [k,v] of Object.entries(part)){
      check(Object.hasOwn(base[g],k));
      if(g==="predefined"){
        check(k==="data"&&Array.isArray(v)&&v.every(t=>obj(t)&&str(t.title)&&str(t.text)&&Object.keys(t).every(i=>["title","text"].includes(i))));
      }else check(typeof v===typeof base[g][k]&&(str(v)||typeof v==="boolean"||
        (k==="foldHeight"&&Number.isInteger(v)&&v>=100&&v<=1200)));
    }
  }
  for(const k of extra.slice(1))if(k in data)check(str(data[k]));
  if("textareaSizes" in data){
    check(obj(data.textareaSizes));
    for(const [k,v] of Object.entries(data.textareaSizes)){
      check(k.includes(":")&&obj(v)&&Object.keys(v).every(i=>["w","h"].includes(i))&&
        [v.w,v.h].every(x=>str(x)&&/^(?:\d+(?:\.\d+)?(?:px|%)|auto)$/.test(x)));
    }
  }
}
function draft(k,v){
  check(k.startsWith(prefix)&&/:[0-9a-f]{32}$/.test(k));
  const a=JSON.parse(decodeURIComponent(k.slice(prefix.length,-33)));
  check(Array.isArray(a)&&a.length===4&&a.every(str)&&/^https?:\/\//.test(a[0])&&
    new URL(a[0]).origin===a[0]&&a[1].length>0&&a[1].length<=128&&
    ["reply","quote","edit","new"].includes(a[2])&&/^\d{1,20}$/.test(a[3]));
  check(obj(v)&&str(v.body)&&v.body.length<=250000&&(v.subject===null||
    str(v.subject)&&v.subject.length<=4000)&&Number.isSafeInteger(v.updatedAt)&&v.updatedAt<=Date.now()+60000);
  return {body:v.body,subject:v.subject,updatedAt:v.updatedAt};
}
const fresh=v=>v.updatedAt>Date.now()-2592000000;
async function current(){
  const settings=await browser.runtime.sendMessage({type:"getSettings"});
  return {...Object.fromEntries(groups.map(k=>[k,settings[k]])),...await db.get(extra)};
}
const panel=document.createElement("section");
document.body.append(panel);
function add(tag,label){
  const n=document.createElement(tag);n.textContent=label;panel.append(n);return n;
}
add("h2","Záloha a obnova");
add("p","Export zahrnuje uložené volby, domény, šablony, formát seznamů a velikosti editoru. Změny nejdřív ulož tlačítkem Uložit vše.");
const label=add("label"," Zahrnout koncepty do exportu i importu (nešifrovaný text)");
const include=document.createElement("input");include.type="checkbox";label.prepend(include);
add("p","Import nahradí uložené volby a šablony. Platné koncepty se pouze doplní. Předchozí nastavení lze obnovit do dalšího importu.");
const file=add("input","");file.type="file";file.accept=".json";file.hidden=true;
const status=document.createElement("p");status.setAttribute("role","status");
const controls=[];
function button(title,fn){
  const b=add("button",title);b.type="button";b.style.margin="5px";controls.push(b);
  b.onclick=async()=>{
    controls.forEach(n=>n.disabled=true);
    try{await fn()}catch(e){status.textContent="Chyba – "+e.message}
    finally{controls.forEach(n=>n.disabled=false)}
  };
}
button("Exportovat JSON",async()=>{
  const data=await current();validate(data,data);
  const drafts={};
  if(include.checked)for(const [k,v] of Object.entries(await db.get(null)))
    if(k.startsWith(prefix)&&fresh(v))drafts[k]=draft(k,v);
  const date=new Date().toISOString();
  const blob=new Blob([json({format:"Drobbek",schema:1,date,data,drafts})],{type:"application/json"});
  if(blob.size>16777216)throw Error("Záloha přesahuje 16 MB.");
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download="Drobbek-"+DrobbekVersion.current()+"-backup-"+date.slice(0,10)+".json";
  panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  status.textContent="Export předán Firefoxu. Počet konceptů – "+Object.keys(drafts).length;
});
button("Vybrat JSON",()=>{file.value="";file.click()});
file.onchange=async()=>{
  if(!file.files.length)return;
  controls.forEach(n=>n.disabled=true);
  try{
    const f=file.files[0];check(f.size<=16777216);
    const x=JSON.parse(await f.text()),prev=await current();
    check(x?.format==="Drobbek"&&x.schema===1&&obj(x.drafts));
    validate(migrate(x.data,prev),prev);
    const added={};
    if(include.checked){
      const existing=await db.get(null);
      for(const [k,v] of Object.entries(x.drafts)){
        const d=draft(k,v);
        if(fresh(d)&&!Object.hasOwn(existing,k))added[k]=d;
      }
    }
    const names=["Psaní","Prohlížení","Domény","Moderování","Šablony","Rozměry","Hlavička","Řádek seznamu"];
    const changes=keys.map((k,i)=>Object.hasOwn(x.data,k)&&json(x.data[k])!==json(prev[k])?names[i]:"").filter(Boolean);
    const n=Object.keys(added).length;
    if(!changes.length&&!n){status.textContent="Žádné změny.";return}
    const l=x.data.lists;
    if(!confirm("Změny – "+changes.join(", ")+"\nŠablony – "+prev.predefined.data.length+" → "+x.data.predefined.data.length+
      "\nNové koncepty – "+n+"\nPovolené domény – "+(l.whitelist.trim()||"všechny")+
      "\nZakázané domény – "+l.blacklist+"\nNeuložené změny se ztratí. Importovat?"))return;
    if(json(await current())!==json(prev)||Object.keys(await db.get(Object.keys(added))).length)
      throw Error("Nastavení nebo koncepty se změnily. Zopakuj import.");
    await db.set({...x.data,...added,[undo]:prev});
    location.reload();
  }catch(e){status.textContent="Import se nezdařil – "+e.message}
  finally{controls.forEach(n=>n.disabled=false)}
};
button("Obnovit nastavení před importem",async()=>{
  const prev=(await db.get(undo))[undo];
  if(!prev){status.textContent="Zatím nebyl proveden import.";return}
  const base=await current();
  validate(migrate(prev,base),base);
  if(!confirm("Obnovit předchozí nastavení a šablony? Přidané koncepty zůstanou zachovány."))return;
  await db.set(prev);
  await db.remove(extra.filter(k=>!Object.hasOwn(prev,k)));
  await db.remove(undo);
  location.reload();
});
panel.append(status);
})();