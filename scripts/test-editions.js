// Offline integration check. No browser credentials or Firebase connection.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'edition-check-'));
const store = new Map();
const read = file => fs.readFileSync(file,'utf8');
function editor(key) {
  const base = key === 'wellington' ? '/' : '/'+key+'/';
  const file = name => read(path.join(tmp,base,name));
  const home = file('index.html');
  const admin = file('admin/index.html');
  const config = html => html.match(/id="editionConfig">(.+?)<\/script>/)[1];
  assert.equal(config(home),config(admin));
  assert.equal(JSON.parse(config(home)).id,key);
  for (const page of [home,admin,file('this-weekend/index.html')]) {
    assert(!/@@\w+@@|gstatic.com\/firebasejs|googletagmanager|serviceWorker.register/.test(page));
    assert(page.includes('noindex'));
    assert(page.includes('local-preview.js'));
  }
  if (key === 'tauranga') {
    assert(!home.includes('whatsonwellington.co.nz'));
    assert(!home.includes('Hutt Valley'));
    assert(!home.includes('section-santa'));
    assert(home.includes('value="papamoa"'));
    assert(file('mount-maunganui/index.html').includes('<base href="/tauranga/">'));
    assert(!file('js/events-data.js').includes('wellington'));
  }
  const nodes = {};
  const el = () => ({value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){}},
    addEventListener(){},removeAttribute(){},focus(){},reset(){},setAttribute(){}});
  const document = {getElementById:id => nodes[id] ??= el(),querySelectorAll:()=>[],addEventListener(){}};
  document.getElementById('editionConfig').textContent=config(admin);
  document.getElementById('management').hidden=true;
  document.body={dataset:{}};
  const ctx=vm.createContext({
    document, console, assert, URL, queueMicrotask, URLSearchParams, crypto:require('node:crypto'),
    location:{hostname:'localhost',pathname:base+'admin/',search:''},
    setTimeout(){},clearTimeout(){},addEventListener(){},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
  });
  ctx.window=ctx;
  for (const name of ['js/edition.js','js/local-preview.js','js/event-dates.js','js/event-catalogue.js','js/events-data.js','admin/admin.js']) {
    vm.runInContext(file(name),ctx,{filename:name});
  }
  const browser = vm.createContext({document,console,URLSearchParams,URL,queueMicrotask,
    localStorage:ctx.localStorage,location:ctx.location,addEventListener(){}});
  browser.window=browser;
  for(const name of ['js/edition.js','js/local-preview.js','js/event-dates.js','js/event-catalogue.js','js/events-data.js','js/planner.js','js/script.js']) {
    vm.runInContext(file(name),browser,{filename:name});
  }
  assert.equal(vm.runInContext("eventHref('event-123')",browser),base+'?e=event-123');
  assert.equal(vm.runInContext("SECTION_TITLES.events",browser),JSON.parse(config(home)).name+" Events - What's On "+JSON.parse(config(home)).name);
  return code => vm.runInContext('(async()=>{'+code+'})()',ctx);
}
async function check() {
  execFileSync('python3',[path.join(root,'scripts/build-guides.py'),'--preview',tmp]);
  const live = read(path.join(root,'index.html'));
  assert(live.includes('https://whatsonwellington.co.nz/'));
  assert(!live.includes('local-preview.js') && !live.includes('/tauranga/'));
  const release=path.join(tmp,'release');
  execFileSync('python3',[path.join(root,'scripts/build-guides.py'),'--release',release]);
  const target=path.join(release,'whatsonwellington.co.nz');
  assert(!fs.existsSync(path.join(target,'tauranga')));
  assert(!fs.existsSync(path.join(target,'js/local-preview.js')));
  for (const file of ['index.html','admin/index.html','sitemap.xml','this-weekend/index.html','free-events/index.html','school-holidays/index.html','kapiti/index.html','hutt-valley/index.html','rainy-day-activities/index.html','under-fives/index.html']) {
    assert(read(path.join(root,file))===read(path.join(target,file)), 'Rebuild '+file+' using python3 scripts/build-guides.py');
  }
  const wellington=editor('wellington');
  const previews = ['tauranga','auckland','christchurch'].map(key => {
    assert(!live.includes('/'+key+'/'));
    assert(!fs.existsSync(path.join(target,key)));
    return editor(key);
  });
  await new Promise(resolve=>setImmediate(resolve));
  for (const run of [wellington,...previews]) {
    await run(`
      assert.equal(eventsState,'ready');
      const monday=addCalendarDays(eventWeekStart(aucklandToday()),7);
      const record={title:EDITION.name, publicId:'same', date:monday, active:true,
        type:'other',region:DEFAULT_AREA,img:'https://example.org/poster.jpg'};
      await editionCollection(db,'events').doc('fixture').set(record);
      assert.equal(publishedEvents.find(e=>e.publicId==='same').title,EDITION.name);
      assert(matchesArea(DEFAULT_AREA,record.region));
      assert(!belongsToEdition({...record,edition:'unknown'}));
      assert.equal(EDITION_PREFIX,EDITION.id==='wellington'?'':'editions/'+EDITION.id+'/');
    `);
  }
  for (const preview of previews) await preview(`
    const monday=addCalendarDays(eventWeekStart(aucklandToday()),7);
    assert.equal(publishedEvents.length,1);
    assert.equal(publishedEvents[0].title,EDITION.name);
    await toggleWeeklyPick('same',monday);
    assert.equal(savedWeeklyPicks[monday][0],'same');
    openModal('fixture');
    document.getElementById('fTitle').value='Changed';
    await handleFormSubmit({preventDefault(){}});
    assert.equal(publishedEvents[0].title,'Changed');
    assert.equal(eventSlug(publishedEvents[0]),'same');
    await toggleWeeklyPick('same',monday);
    assert.equal(savedWeeklyPicks[monday].length,0);
  `);
  await wellington(`
    assert.equal(publishedEvents.find(e=>e.publicId==='same').title,'Wellington');
    assert.equal(Object.keys(savedWeeklyPicks).length,0);
    assert(matchesArea('hutt','upper-hutt'));
  `);
  console.log('Passed shared builds, preview isolation, event edits, stable links and weekly stars');
}
check().finally(()=>fs.rmSync(tmp,{recursive:true,force:true})).catch(err=>{console.error(err);process.exitCode=1});
