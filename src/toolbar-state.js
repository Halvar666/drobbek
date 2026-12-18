/* SPDX-License-Identifier: MPL-2.0 */
(function(){
  "use strict";
  async function paint(tabId,active){
    try {
      await Promise.all([
        browser.browserAction.setIcon({tabId,path:active?"icons/icon_on.png":"icons/icon_off.png"}),
        browser.browserAction.setTitle({tabId,title:DrobbekVersion.title()+(active?" – aktivní":" – neaktivní")})
      ]);
    } catch { /* Tab has already closed. */ }
  }
  browser.tabs.onUpdated.addListener((tabId,change)=>{
    if(change.status==="loading")void paint(tabId,false);
  });
  browser.runtime.onMessage.addListener((msg,sender)=>{
    if(msg?.type==="drobbekPageState" && sender.frameId===0 && Number.isInteger(sender.tab?.id))
      return paint(sender.tab.id,msg.active===true);
  });
})();
