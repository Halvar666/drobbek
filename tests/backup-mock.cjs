const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const defaults = JSON.parse(JSON.stringify(vm.runInNewContext(
  fs.readFileSync('src/background.js','utf8').split('async function getSettings')[0]+';DEFAULTS'
)));
const stored = structuredClone(defaults);
const local = {
 async get(keys){
   if(keys==null)return structuredClone(stored);
   if(typeof keys==='string')keys=[keys];
   return structuredClone(Object.fromEntries(keys.filter(k=>Object.hasOwn(stored,k)).map(k=>[k,stored[k]])));
 },
 async set(data){Object.assign(stored,structuredClone(data))},
 async remove(keys){for(const k of [].concat(keys))delete stored[k]}
};
let blob, download;
const nodes=[];
function createElement(tag){
 const el={tag,style:{},append(){},prepend(){},remove(){},setAttribute(){},click(){download=this.download}};
 nodes.push(el);return el;
}
const context={
 document:{createElement,body:createElement('body')},
 browser:{storage:{local},runtime:{getManifest:()=>JSON.parse(fs.readFileSync("src/manifest.json","utf8")),sendMessage:()=>local.get(Object.keys(defaults))}},
 URL:class extends URL{static createObjectURL(b){blob=b;return 'blob:test'}},
 Blob,location:{reload(){}},confirm:()=>true,setTimeout(){}
};
vm.runInNewContext(fs.readFileSync("src/version.js","utf8"),context);
vm.runInNewContext(fs.readFileSync('src/options/backup.js','utf8'),context);
const button=name=>nodes.find(n=>n.tag==='button'&&n.textContent===name);
const file=nodes.find(n=>n.type==='file');
async function load(data){
 file.files=[new Blob([JSON.stringify(data)])];await file.onchange();
}
(async()=>{
 await button('Exportovat JSON').onclick();
 assert.match(download,/^Drobbek-2\.0\.0b3-backup-/);
 const saved=JSON.parse(await blob.text());
 assert.deepEqual(saved.data,defaults);assert.equal(saved.schema,1);
 assert.deepEqual(saved.drafts,{});
 stored.view.hideAvatars=true;
 await load(saved);
 assert.equal(stored.view.hideAvatars,false);
 await button('Obnovit nastavení před importem').onclick();
 assert.equal(stored.view.hideAvatars,true);
 const invalid=structuredClone(saved);
 invalid.data.view.unrecognized=true;
 await load(invalid);assert.equal(stored.view.hideAvatars,true);
 assert.equal(stored.drobbekBackupUndo1,undefined);
 const older=structuredClone(saved);
 delete older.data.view.internalLinkNames;
 stored.view.internalLinkNames=false;
 older.data.view.hideAvatars=false;
 await load(older);
 assert.equal(stored.view.hideAvatars,false);
 assert.equal(stored.view.internalLinkNames,false);
 await button('Obnovit nastavení před importem').onclick();
 assert.equal(stored.view.hideAvatars,true);
 assert.equal(stored.view.internalLinkNames,false);
 console.log('5 backup tests passed (mocked export, import, undo, invalid data, older schema)');
})().catch(err=>{console.error(err);process.exitCode=1});
