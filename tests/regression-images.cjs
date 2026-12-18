const assert=require('node:assert/strict');
const fs=require('node:fs');
const a=require('../src/content/moderator.js');
const base='https://www.warforum.xyz/posting.php?mode=editpost&p=123';
const wrap=u=>'[img]'+u+'[/img]';
const thumbnail=(outer,inner)=>'[url='+outer+']'+wrap(inner)+'[/url]';
const select=(url, occurrence=0, occurrenceCount=1,kind='image',linkUrl='')=>({url,occurrence,occurrenceCount,kind,linkUrl});
const fix=JSON.parse(fs.readFileSync('tests/fixtures/legacy-image-fixture.json','utf8'));
let n=0;function test(name,fn){fn();n++;console.log('PASS',name)}
test('b2a7 removes only selected second legacy picture from legacy fixture',()=>{
 const t=fix.original.map(wrap).join('\n');
 const r=a.replaceSelectedImageTags(t,[select(fix.rendered[1])],base,'remove');
 assert.equal(r.ok,true);assert.equal(r.text,wrap(fix.original[0])+'\n');
});
test('select first legacy picture and preserve the second',()=>{
 const t=fix.original.map(wrap).join('\n');
 const r=a.replaceSelectedImageTags(t,[select(fix.rendered[0])],base,'remove');
 assert.equal(r.text,'\n'+wrap(fix.original[1]));
});
test('legacy conversion preserves original address, including http',()=>{
 const t=fix.original.map(wrap).join('\n');
 const r=a.replaceSelectedImageTags(t,[select(fix.rendered[1])],base,'convert');
 assert.equal(r.text,wrap(fix.original[0])+'\n[code]'+fix.original[1]+'[/code]');
});
test('both legacy images selected',()=>{
 let t=fix.original.map(wrap).join('\n');
 assert.equal(a.replaceSelectedImageTags(t,fix.rendered.map(x=>select(x)),base,'remove').text,'\n');
});
test('protocol upgrade only for recognized Postimages family',()=>{
 assert.equal(a.normalizeImageUrl('http://s19.postimg.org/id/a.png',base),'https://s19.postimg.cc/id/a.png');
 assert.equal(a.normalizeImageUrl('http://example.test/a.png',base),'http://example.test/a.png');
});
test('do not conflate distinct shards or paths',()=>{
 const source=wrap('http://s19.postimg.org/id/a.png');
 for(const url of ['https://i.postimg.cc/id/a.png','https://s18.postimg.cc/id/a.png','https://s19.postimg.cc/other/a.png'])
 assert.equal(a.replaceSelectedImageTags(source,[select(url)],base,'remove').ok,false);
});
test('normalize other Warforum aliases including subdomains',()=>{
 for(const [oldHost,newHost] of [['t5.pixhost.org','t5.pixhost.to'],['s8.pixxxels.org','s8.pixxxels.cc']]){
  const t=wrap('https://'+oldHost+'/id/a.jpg');
  assert.equal(a.replaceSelectedImageTags(t,[select('https://'+newHost+'/id/a.jpg')],base,'remove').text,'');
 }
});
test('no rewrite for similarly named unrelated domain',()=>{
 assert.equal(a.normalizeImageUrl('https://evilpostimg.org/x.png',base),'https://evilpostimg.org/x.png');
});
test('query string and case-sensitive path remain distinct',()=>{
 const t=wrap('http://s19.postimg.org/Ab/a.png?q=1');
 for(const u of ['https://s19.postimg.cc/ab/a.png?q=1','https://s19.postimg.cc/Ab/a.png?q=2'])
 assert.equal(a.replaceSelectedImageTags(t,[select(u)],base,'remove').ok,false);
});
test('Postimages outer clickable thumbnail with source rewritten',()=>{
 const t=thumbnail('http://postimg.org/image/id/','http://s19.postimg.org/id/a.jpg');
 const chosen=select('https://s19.postimg.cc/id/a.jpg',0,1,'thumbnail','https://postimg.cc/image/id/');
 assert.equal(a.replaceSelectedImageTags(t,[chosen],base,'remove').text,'');
 assert.equal(a.replaceSelectedImageTags(t,[chosen],base,'convert').text,'[code]http://postimg.org/image/id/[/code]');
});
test('generic clickable thumbnail supported and outer URL preserved',()=>{
 const t='x '+thumbnail('https://example.test/image/A','https://cdn.test/a.jpg')+' y';
 const chosen=select('https://cdn.test/a.jpg',0,1,'thumbnail','https://example.test/image/A');
 assert.equal(a.replaceSelectedImageTags(t,[chosen],base,'remove').text,'x  y');
 assert.equal(a.replaceSelectedImageTags(t,[chosen],base,'convert').text,'x [code]https://example.test/image/A[/code] y');
});
test('generic plain image conversion keeps original spaces and line break outside tag',()=>{
 const t='[IMG]  https://example.test/a.jpg  [/IMG]\nnext';
 const r=a.replaceSelectedImageTags(t,[select('https://example.test/a.jpg')],base,'convert');
 assert.equal(r.text,'[code]  https://example.test/a.jpg  [/code]\nnext');
});
test('duplicate occurrences identified by canonical key and count',()=>{
 const first=wrap('http://s19.postimg.org/id/a.jpg'),second=wrap('https://s19.postimg.cc/id/a.jpg');
 const t=first+'\n'+second;
 const r=a.replaceSelectedImageTags(t,[select('https://s19.postimg.cc/id/a.jpg',1,2)],base,'remove');
 assert.equal(r.text,first+'\n');
});
test('ambiguous duplicate count mismatch leaves text untouched',()=>{
 const t=wrap('http://s19.postimg.org/id/a.jpg')+'\n'+wrap('https://s19.postimg.cc/id/a.jpg');
 const r=a.replaceSelectedImageTags(t,[select('https://s19.postimg.cc/id/a.jpg',0,1)],base,'remove');
 assert.equal(r.ok,false);assert.equal(r.text,t);
});
test('unmatched placeholder never guesses matching path by filename or order',()=>{
 const t=fix.original.map(wrap).join('\n');
 const r=a.replaceSelectedImageTags(t,[select('https://s19.postimg.cc/noimage.png')],base,'remove');
 assert.equal(r.ok,false);assert.equal(r.text,t);assert.deepEqual(r.matchedIndices,[]);
 const entries=a.collectImageTags(t,base);
 assert.equal(a.replaceSourceImageTags(t,entries,[1],'remove').text,wrap(fix.original[0])+'\n');
});
test('mixed exact and unavailable candidates do not partially edit, manual list preselects only matched',()=>{
 const t=fix.original.map(wrap).join('\n');
 const r=a.replaceSelectedImageTags(t,[select(fix.rendered[0]),select('https://s19.postimg.cc/placeholder.png')],base,'remove');
 assert.equal(r.ok,false);assert.equal(r.text,t);assert.deepEqual(r.matchedIndices,[0]);assert.equal(r.missing,1);
});
test('manual selection refuses stale source positions',()=>{
 const t=fix.original.map(wrap).join('\n'),entries=a.collectImageTags(t,base);
 assert.equal(a.replaceSourceImageTags('edited '+t,entries,[1],'remove').ok,false);
});
test('protected code examples and unknown BBCode never modified',()=>{
 const u='https://example.test/a.jpg',tag=wrap(u), t='[code]'+tag+'[/code]\n[noparse]'+tag+'[/noparse]\n[pre]'+tag+'[/pre]\n'+tag;
 const entries=a.collectImageTags(t,base);
 assert.equal(entries.length,1);assert.equal(entries[0].start,t.lastIndexOf(tag));
 assert.equal(a.replaceSelectedImageTags(t,[select(u)],base,'remove').text,t.slice(0,-tag.length));
});
test('unclosed protected code remains literal',()=>assert.equal(a.collectImageTags('[code]'+wrap('https://example.test/a.jpg'),base).length,0));
test('malformed nested image not mistaken for valid source range',()=>assert.equal(a.collectImageTags('[img]oops[img]https://example.test/a.jpg[/img]',base).length,0));
console.log(n+' image parser regression tests passed');
