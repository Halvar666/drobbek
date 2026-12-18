/* SPDX-License-Identifier: MPL-2.0 */
const assert=require("node:assert/strict");
const path=require("node:path");
const { chromium }=require("playwright");
const root=path.resolve(__dirname,"../src");
const prefix="drobbekDraftV1:";
const base="https://www.warforum.xyz/";
const scripts=["../topic-index.js","bbcode.js","moderator.js","view.js","drafts.js","preview.js","quotes.js","topic-check.js","folding.js","editor-tools.js","content.js"];
const data={post:{autoDrafts:true,topicDuplicateCheck:false}};
const deep=x=>JSON.parse(JSON.stringify(x));
const records=()=>Object.entries(data).filter(([k])=>k.startsWith(prefix));
let context,browser;
let count=0;
function fixture(raw) {
  const u=new URL(raw);
  const page=u.pathname.split("/").pop();
  const mode=u.searchParams.get("mode")||"reply";
  const user=u.searchParams.get("u")||"Alice";
  const topic=u.searchParams.get("t")||"123";
  const post=u.searchParams.get("p")||"456";
  const forum=u.searchParams.get("f")||"42";
  const quick=page==="viewtopic.php";
  const name=quick?"input":"message";
  const login=user==="guest"?"<a href='login.php'>Přihlásit</a>":`<td class="topnav"><a href='login.php?logout=true&amp;sid=irrelevant'>Odhlášení [ ${user} ]</a></td>`;
  return `<!doctype html><meta charset="utf-8"><style>body{background:#282828;color:#eee;font:13px sans-serif}form{width:850px}textarea{width:800px;height:200px;background:#303030;color:#ddd}</style>
    <table><tr>${login}</tr></table><form name="post" method="post" action="${page==="privmsg.php"?"privmsg.php":"posting.php"}">
    <input type="hidden" name="mode" value="${mode}">
    <input type="hidden" name="t" value="${u.searchParams.get("conflict")?"999":topic}">
    <input type="hidden" name="p" value="${post}"><input type="hidden" name="f" value="${forum}">
    ${quick?"":'<input name="subject" value="'+(mode==="editpost"?"Existing subject":"")+'">'}
    <textarea name="${name}">${mode==="editpost"?"Original text":""}</textarea>
    <button name="preview" type="submit">Náhled fóra</button>
    <button name="post" type="submit">Odeslat</button>
    </form><script>document.forms.post.addEventListener("submit",e=>e.preventDefault());</script>`;
}
async function open(url,opts={}) {
  const page=await context.newPage();
  await page.goto(base+url);
  await page.evaluate(opts=>{window.__private=!!opts.private},opts);
  for(const name of scripts) await page.addScriptTag({path:path.join(root,"content",name)});
  await page.waitForTimeout(100);
  if(opts.without) assert.equal(await page.locator(".dbb-drafts").count(),0);
  else await page.locator(".dbb-drafts-status").waitFor();
  return page;
}
async function test(name,fn){await fn(); count++; console.log("PASS",name);}
async function waitFor(fn,timeout=4000) {
  const start=Date.now();
  while(Date.now()-start<timeout){if(fn())return;await new Promise(r=>setTimeout(r,30))}
  throw Error("timed out waiting for storage");
}
const info = key=>JSON.parse(decodeURIComponent(key.slice(prefix.length,key.lastIndexOf(":"))));
const scoped = (user,kind,target) => records().filter(([k])=>JSON.stringify(info(k).slice(1))===JSON.stringify([user,kind,target]));
async function main(){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
  context=await browser.newContext();
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin===new URL(base).origin&&route.request().isNavigationRequest())return route.fulfill({contentType:"text/html",body:fixture(u.href)});
    return route.abort();
  });
  await context.exposeBinding("__storage",async ({page},action,arg)=>{
    if(action==="get"){
      const keys=arg===null?Object.keys(data):Array.isArray(arg)?arg:[arg];
      return deep(Object.fromEntries(keys.filter(k=>k in data).map(k=>[k,data[k]])));
    }
    const changes={};
    if(action==="set"){
      for(const [k,v] of Object.entries(arg)){changes[k]={oldValue:data[k],newValue:v};data[k]=deep(v)}
    }else if(action==="remove"){
      for(const k of (Array.isArray(arg)?arg:[arg])){if(k in data){changes[k]={oldValue:data[k]};delete data[k]}}
    }
    for(const p of context.pages())if(p!==page&&!p.isClosed())void p.evaluate(c=>window.__notify?.(c),changes).catch(()=>{});
    return changes;
  });
  await context.addInitScript(()=>{
    const listeners=new Set();
    window.__notify=c=>{for(const cb of listeners)cb(c,"local")};
    const settings=async()=>{
      const got=await window.__storage("get",["post"]);
      return {lists:{whitelist:"warforum.xyz",blacklist:""},
        post:{resizeTextarea:false,livePreview:true,internalCheck:true,lineNumbers:true,
          quickMsgSmiles:false,quickMsgBBtags:false,clickableNicks:false,quickQuote:false,selectedQuote:false,multiQuote:false,searchNreplace:false,...got.post},
        view:{},mod:{imgToCode:false,removeImages:false},predefined:{data:[]}};
    };
    window.browser={
      extension:{get inIncognitoContext(){return !!window.__private}},
      runtime:{sendMessage:async msg=>msg.type==="getSettings"?settings():{ok:false},onMessage:{addListener(){}}},
      storage:{local:{get:k=>window.__storage("get",k),
        set:async v=>{window.__notify(await window.__storage("set",v));},
        remove:async k=>{window.__notify(await window.__storage("remove",k));}},
        onChanged:{addListener:cb=>listeners.add(cb),removeListener:cb=>listeners.delete(cb)}}};
    window.confirm=()=>true;
  });
  let first,second,oldKey;
  await test("quick reply saves raw BBCode, including invalid tags and Czech letters",async()=>{
    first=await open("viewtopic.php?t=123&start=0&sid=abc");
    await first.locator("textarea").fill("[b]Příspěvek\n[/img");
    await waitFor(()=>scoped("Alice","reply","123").length===1);
    const [key,draft]=scoped("Alice","reply","123")[0];
    oldKey=key;
    assert.equal(draft.body,"[b]Příspěvek\n[/img");assert.equal(draft.subject,null);
    assert.ok(!key.includes("sid")&&!key.includes("start"));
    assert.ok(await first.locator(".dbb-bbcheck-error").count()>0);
  });
  await test("reopened page with different session and pagination never restores automatically",async()=>{
    second=await open("viewtopic.php?t=123&start=20&sid=def");
    assert.equal(await second.locator("textarea").inputValue(),"");
    await second.locator(".dbb-drafts-picker").waitFor();
    assert.equal(await second.locator(".dbb-drafts-picker option").count(),1);
    await second.getByRole("button",{name:"Obnovit",exact:true}).click();
    assert.equal(await second.locator("textarea").inputValue(),"[b]Příspěvek\n[/img");
    assert.ok(await second.locator(".dbb-bbcheck-error").count()>0);
    assert.equal(scoped("Alice","reply","123").length,1);
  });
  await test("simultaneously opened editors keep separate copies",async()=>{
    await second.locator("textarea").fill("second window");
    await waitFor(()=>scoped("Alice","reply","123").length===2);
    assert.equal(data[oldKey].body,"[b]Příspěvek\n[/img");
    assert.ok(scoped("Alice","reply","123").some(([,r])=>r.body==="second window"));
    await first.locator("textarea").fill("first window");
    await waitFor(()=>data[oldKey].body==="first window");
    assert.ok(scoped("Alice","reply","123").some(([,r])=>r.body==="second window"));
  });
  await test("restore canceled, then restore preserves current draft as separate copy",async()=>{
    await second.evaluate(()=>window.confirm=()=>false);
    await second.locator(".dbb-drafts-picker").selectOption(oldKey);
    await second.getByRole("button",{name:"Obnovit",exact:true}).click();
    assert.equal(await second.locator("textarea").inputValue(),"second window");
    await second.evaluate(()=>window.confirm=()=>true);
    await second.getByRole("button",{name:"Obnovit",exact:true}).click();
    await second.waitForFunction(()=>document.querySelector("textarea").value==="first window");
    await second.locator("textarea").fill("third draft");
    await waitFor(()=>scoped("Alice","reply","123").length===3);
    assert.ok(scoped("Alice","reply","123").some(([,r])=>r.body==="second window"));
    assert.equal(data[oldKey].body,"first window");
  });
  await test("same topic in full editor can restore quick reply",async()=>{
    const p=await open("posting.php?mode=reply&t=123");
    assert.equal(await p.locator(".dbb-drafts-picker option").count(),3);
    await p.locator("input[name=subject]").fill("Keep this subject");
    await p.locator(".dbb-drafts-picker").selectOption(oldKey);
    await p.getByRole("button",{name:"Obnovit",exact:true}).click();
    await p.waitForFunction(()=>document.querySelector("textarea").value==="first window");
    assert.equal(await p.locator("input[name=subject]").inputValue(),"Keep this subject");
    await p.close();
  });
  await test("independent accounts, topic IDs, edit and new topic scopes",async()=>{
    for(const url of ["viewtopic.php?t=123&u=Bob","viewtopic.php?t=124","posting.php?mode=editpost&p=456&t=123","posting.php?mode=newtopic&f=42"]){
      const p=await open(url);
      assert.equal(await p.locator(".dbb-drafts-picker option").count(),0);
      await p.close();
    }
  });
  await test("new topic saves both subject and text, and restores them",async()=>{
    const p=await open("posting.php?mode=newtopic&f=42");
    await p.locator("input[name=subject]").fill("Nový předmět");
    await p.locator("textarea").fill("Text nového tématu");
    await p.getByRole("button",{name:"Uložit koncept"}).click();
    await waitFor(()=>scoped("Alice","new","42").some(([,r])=>r.subject==="Nový předmět"&&r.body==="Text nového tématu"));
    await p.close();
    const q=await open("posting.php?mode=newtopic&f=42");
    await q.getByRole("button",{name:"Obnovit",exact:true}).click();
    assert.equal(await q.locator("input[name=subject]").inputValue(),"Nový předmět");
    assert.equal(await q.locator("textarea").inputValue(),"Text nového tématu");
    await q.close();
  });
  await test("opening an edit never saves or replaces the original text; actual edits saved",async()=>{
    const p=await open("posting.php?mode=editpost&p=456&t=123");
    await p.waitForTimeout(2150);
    assert.equal(scoped("Alice","edit","456").length,0);
    assert.equal(await p.locator("textarea").inputValue(),"Original text");
    await p.locator("textarea").fill("Edited text");
    await waitFor(()=>scoped("Alice","edit","456").length===1);
    await p.close();
    const q=await open("posting.php?mode=editpost&p=456&t=123");
    assert.equal(await q.locator("textarea").inputValue(),"Original text");
    await q.getByRole("button",{name:"Obnovit",exact:true}).click();
    assert.equal(await q.locator("textarea").inputValue(),"Edited text");
    await q.close();
  });
  await test("native toolbar direct value assignment and continuous typing are saved",async()=>{
    const p=await open("viewtopic.php?t=800");
    await p.evaluate(()=>document.querySelector("textarea").value="native toolbar");
    await waitFor(()=>scoped("Alice","reply","800").some(([,r])=>r.body==="native toolbar"));
    const start=Date.now();
    while(Date.now()-start<2400){await p.locator("textarea").press("End");await p.locator("textarea").press("x");await p.waitForTimeout(180);}
    assert.ok(scoped("Alice","reply","800").some(([,r])=>r.body.length>"native toolbar".length));
    await p.close();
  });
  await test("preview and cancelled submit do not erase draft; immediate submit flush",async()=>{
    const p=await open("viewtopic.php?t=900");
    await p.locator("textarea").fill("immediate send");
    await p.locator("button[name=post]").click();
    await waitFor(()=>scoped("Alice","reply","900").some(([,r])=>r.body==="immediate send"));
    await p.locator("button[name=preview]").click();
    assert.equal(scoped("Alice","reply","900").length,1);
    await p.close();
  });
  await test("manually discarding an own copy leaves editor text and does not recreate without changes",async()=>{
    const p=await open("viewtopic.php?t=901");
    await p.locator("textarea").fill("to remove");
    await waitFor(()=>scoped("Alice","reply","901").length===1);
    await p.getByRole("button",{name:"Zahodit kopii"}).click();
    await waitFor(()=>scoped("Alice","reply","901").length===0);
    await p.waitForTimeout(2500);
    assert.equal(scoped("Alice","reply","901").length,0);
    assert.equal(await p.locator("textarea").inputValue(),"to remove");
    await p.locator("textarea").fill("changed");
    await waitFor(()=>scoped("Alice","reply","901").length===1);
    await p.close();
  });
  await test("private messages, unidentified accounts, inconsistent topic IDs, private context excluded",async()=>{
    for(const [url,opts] of [["privmsg.php?mode=reply&t=123",{}],["viewtopic.php?t=123&u=guest",{}],["viewtopic.php?t=123&conflict=1",{}],["viewtopic.php?t=123",{private:true}]]){
      const p=await open(url,{...opts,without:true});await p.close();
    }
  });
  await test("expiry removes only old draft records; disabling setting stops open editors and new editors",async()=>{
    const old=prefix+encodeURIComponent(JSON.stringify([base,"Alice","reply","999"]))+":expired";
    data[old]={body:"expired",subject:null,updatedAt:Date.now()-31*86400000};
    const p=await open("viewtopic.php?t=500");
    await waitFor(()=>!(old in data));
    await p.evaluate(()=>browser.storage.local.set({post:{autoDrafts:false}}));
    await p.waitForFunction(()=>!document.querySelector(".dbb-drafts"));
    await p.locator("textarea").fill("not saved");
    await p.waitForTimeout(2200);
    assert.equal(scoped("Alice","reply","500").length,0);
    const q=await open("viewtopic.php?t=500",{without:true});
    await q.close();await p.close();
  });
  await test("DOM preview supports formatting, nested thumbnail, quote, lists, and literal code",async()=>{
    const p=await open("viewtopic.php?t=501",{without:true});
    const editor=p.locator("textarea");
    await editor.fill('[b]tučné [i]kurzíva[/i][/b]\n[quote="Autor"]text[/quote]\n[list][*]a[*]b[/list]\n[code]<script>ignored</script> [b]literal[/b]\n:)[/code]\n[url=https://example.test/][img]https://example.test/x.png[/img][/url]');
    await p.locator(".dbb-preview-btn").click();
    const preview=p.locator(".dbb-preview");
    assert.equal(await preview.locator("strong em").textContent(),"kurzíva");
    assert.equal(await preview.locator(".dbb-qwho").textContent(),"Autor");
    assert.equal(await preview.locator("ul li").count(),2);
    assert.equal(await preview.locator("a > img").count(),1);
    assert.equal(await preview.locator("pre code").textContent(),"<script>ignored</script> [b]literal[/b]\n:)");
    assert.equal(await preview.locator("script").count(),0);
    await p.close();
  });
  await test("preview rejects injection and non-http links without ever parsing HTML",async()=>{
    const p=await open("viewtopic.php?t=502",{without:true});
    await p.locator("textarea").fill('[img]https://x.test/abc"onerror="alert(1)[/img]\n[url=javascript:alert(1)]click[/url]\n[url=https://x.test/"onclick="alert(1)]link[/url]\n[quote="<img src=x onerror=alert(1)>"]<script>alert(1)</script>[/quote]');
    await p.locator(".dbb-preview-btn").click();
    const preview=p.locator(".dbb-preview");
    assert.equal(await preview.locator("a,img,script,[onerror],[onclick]").count(),0);
    assert.match(await preview.textContent(),/<script>alert\(1\)<\/script>/);
    await p.close();
  });
  console.log(count+" browser integration tests passed (Chromium DOM, mocked Firefox WebExtension storage/runtime)");
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>browser?.close());
