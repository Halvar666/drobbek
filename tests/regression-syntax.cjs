const assert=require('node:assert/strict');
require('../src/content/bbcode.js');
const {analyzeTags}=DrobbekBB;
let n=0;
function test(name,source,marked,expectedMessage,expectedOffset){
 const result=analyzeTags(source);
 assert.deepEqual(result.ranges.map(r=>source.slice(r.start,r.end)),marked,name);
 assert.equal(result.errors.length,marked.length,name);
 if(expectedMessage) assert.ok(result.errors[0].includes(expectedMessage),name);
 if(expectedOffset!==undefined)assert.equal(result.ranges[0].start,expectedOffset,name);
 n++; console.log('PASS',name)
}
test('screenshot: missing right square bracket, line 7','\n'.repeat(6)+'[img]https://example.test/x.jpg[/img',['[/img'],'Řádek 7:',6+'[img]https://example.test/x.jpg'.length);
test('missing left square bracket','[img]https://example.test/x.jpg/img]',['/img]'],'chybí závorka [');
test('missing slash','[img]https://example.test/x.jpg[img]',['[img]'],'Pravděpodobně chybí lomítko','[img]https://example.test/x.jpg'.length);
test('missing slash inside URL thumbnail','[url=https://example.test/a][img]https://example.test/x.jpg[img][/url]',['[img]'],'lomítko','[url=https://example.test/a][img]https://example.test/x.jpg'.length);
test('missing slash on protected code','[code]https://example.test/x[code]',['[code]'],'lomítko','[code]https://example.test/x'.length);
test('missing left bracket opening','img]https://example.test/x[/img]',['img]'],'chybí závorka [');
test('missing right bracket opening, URL touches name','[imghttps://example.test/x[/img]',['[img'],'chybí závorka ]');
test('broken opening with parameter','[url=https://example.test/x[/url]',['[url'],'chybí závorka ]');
test('multiple valid following pairs','[img]x[/img\n[img]x[/img]\n[code]x[/code]',['[/img'],'chybí závorka ]');
test('a malformed own closer of protected block recovers following markup','[code]x\n[/code\n[b]x[/b]',['[/code'],'chybí závorka ]');
test('literal malformed examples inside code','[code]\n[/img\n[b\n/img]\n[/code]',[]);
test('literal malformed protected closing before valid one','[code]\n[/code\n[/code]',[]);
test('literal URL suffix before real closing','[img]https://example.test/x/img][/img]',[]);
test('valid nested identical tags','[b]x[b]\ny[/b][/b]',[]);
test('unrelated bracketed custom tag','[imgcustom]x[/imgcustom]',[]);
test('missing entire closer: existing opener is marked','[img]x',['[img]'],'nemá odpovídající');
test('corrected malformed closing','[img]x[/img]',[]);
test('uppercase damaged closing','[IMG]x[/IMG',['[/IMG'],'chybí závorka ]');
test('broken close with later true close is only reported once','[img]x[/img\n[/img]',['[/img'],'chybí závorka ]');
test('quoted attribution with brackets','[quote="abc [tag]"]x[/quote]',[]);
test('missing slash inside URL before later valid image','[url=https://example.test/a][img]https://example.test/x.jpg[img][/url]\n[img]https://example.test/y.jpg[/img]',['[img]'],'lomítko');
console.log(n+' targeted syntax tests passed');
