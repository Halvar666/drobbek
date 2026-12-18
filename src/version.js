/* SPDX-License-Identifier: MPL-2.0 */
(function(g){
  "use strict";
  // Numeric versions must increase for AMO and Firefox. Reserve a block of
  // 100 build numbers per beta: 01–98 for tests, 99 for the signed beta.
  function publicVersion(version){
    const value=String(version);
    const m=/^(\d+\.\d+\.\d+)\.(\d+)$/.exec(value);
    if(!m)return value;
    const [,base,build]=m, n=Number(build);
    if(base==="2.0.0"){
      if(n===1)return base+"b1";
      if(n>=2&&n<=8)return base+"b2a"+(n-1);
      if(n===9)return base+"b2";
      if(n>=10&&n<=17)return base+"b3a"+(n-9);
    }
    if(n===10000)return base;
    if(n>=100&&n<10000&&n%100!==0){
      const beta=Math.floor(n/100), alpha=n%100;
      return base+"b"+beta+(alpha===99?"":"a"+alpha);
    }
    return value;
  }
  const current=()=>publicVersion(browser.runtime.getManifest().version);
  const title=()=> "Drobbek MOD "+current();
  g.DrobbekVersion={publicVersion,current,title};
})(globalThis);
