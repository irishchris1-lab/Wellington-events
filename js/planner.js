// Shared by the homepage and the themed guide entry points.
const guideTitle = document.title;
let guideKey = document.body.dataset.guide;
let insideOnly = false, youngOnly = false;
const byID = id => document.getElementById(id);
function applyGuide() {
  if (!guideKey) return;
  if (guideKey === 'this-weekend') datePreset = 'weekend';
  if (guideKey === 'rainy-day-activities') insideOnly = true;
  if (guideKey === 'under-fives') youngOnly = true;
  if (guideKey === 'free-events') maxPriceLevel = 0;
  if (Object.hasOwn(EDITION.localGuides, guideKey)) currentRegion = EDITION.localGuides[guideKey];
  if (guideKey === 'school-holidays') {
    if (currentToday > SCHOOL_HOLIDAYS.end) {
      byID('guideIntro').textContent = 'Holiday dates are being updated. Explore this week’s events below.';
    } else {
      datePreset = 'custom';
      customRange = {...SCHOOL_HOLIDAYS,start:laterDate(SCHOOL_HOLIDAYS.start)};
    }
  }
}
function leaveGuide() {
  guideKey = '';
  byID('guideIntro')?.remove();
  document.title = SECTION_TITLES.events;
  history.replaceState(null,'',EDITION.base);
  document.querySelector('link[rel=canonical]').href = location.origin + EDITION.base;
  document.querySelector('meta[property="og:url"]').content = location.origin + EDITION.base;
}
function trackPlan(name, el) {
  const card = el?.closest('[data-event-id]');
  if (typeof gtag === 'function') gtag('event',name,{
    edition:EDITION.id, item_id:card?.dataset.eventId, area:currentRegion, category:currentCategory,
    placement:el?.closest('#highlights-section')?'pick':currentSection,
    price_level:maxPriceLevel, indoor:insideOnly?1:0, date_preset:datePreset
  });
}
function forYoung(ev) {
  return ev.underFives === true || /\b(all ages|under[- ](?:fives?|5s?)|pre-?schoolers?|toddlers?)\b/i.test([ev.family,ev.description,ev.cost].join(' ')) &&
    !/(not (?:suitable )?for|no|excludes?) (?:children )?(?:under|toddlers|pre-?school)/i.test(ev.description || '');
}
function uncertain(ev) {
  const p = eventPrice(ev,curatedEvents);
  return p.estimated || p.tier === 'Unknown';
}
function sessionFor(ev,day) {
  return scheduleFor(ev).filter(p=>nextEventDate([p],day,day,Date.now())===day)
    .sort((a,b)=>a.opening.localeCompare(b.opening))[0];
}
function facts(ev,day,pick=false) {
  const period = sessionFor(ev,day);
  const time = period?.opening ? formatEventClock(period.opening) : ev.time || 'Time TBC';
  const area = Array.from(byID('regionFilter').options).find(o=>o.value===ev.region)?.text;
  const price = eventPrice(ev,curatedEvents);
  const cost = uncertain(ev) ? 'Price TBC' : price.tier==='Free' ? 'Free entry' :
    ev.cost && ev.cost.length<=30 ? ev.cost : PRICE_LABELS[price.tier];
  const setting = ev.indoor ? 'Indoors' : ev.outdoor || ev.type==='outdoor' ? 'Outdoors' : '';
  const ages = ev.ages || [ev.description,ev.cost].join(' ').match(/\b(?:all ages|ages? \d+(?:[-–]\d+|\+)|under[- ]fives?)\b/i)?.[0];
  return [pick && area,time,cost,setting, ages || (typeof ev.family==='string' && ev.family!=='Family' && ev.family)]
    .filter(Boolean).map(escHtml).join(' · ');
}
function shortPick(ev) {
  const copy = ev.description || ev.venue || '';
  const line = copy.match(/^.*?[.!?](?=\s|$)/)?.[0] || copy;
  return line.length>125 ? line.slice(0,122).replace(/\s+\S*$/,'')+'…' : line;
}
function syncPlanner() {
  byID('inside').checked=insideOnly;
  byID('young').checked=youngOnly;
  const count=Number(insideOnly)+Number(youngOnly)+Number(currentCategory!=='all')+Number(maxPriceLevel<MAX_PRICE_LEVEL);
  byID('moreFilters').textContent=count?'Filters ('+count+')':'Filters';
  byID('clearAll').hidden=!count && currentRegion==='all' && datePreset==='this-week';
}
function countResults(unknown) {
  const n=byID('calendarResults').querySelectorAll('.guide-row').length;
  const more=byID('onNowResults').children.length;
  const picksLink=document.querySelector('[data-jump="highlights-section"]');
  picksLink.hidden=byID('highlights-section').hidden;
  document.querySelector('[data-jump="onNowEvents"]').hidden=!more;
  byID('resultCount').textContent = byID('dateRangeSummary').textContent+' · '+n+' upcoming · '+more+' on now';
  byID('budgetNote').hidden=!unknown;
  byID('budgetNote').textContent=unknown+' with unconfirmed prices hidden. Choose Any price in Filters to include them.';
  if (!n && !more && document.activeElement?.closest('#section-events')) trackPlan("zero_results");
  if (guideKey==='this-weekend') document.title=EDITION.name+' with kids this weekend | '+byID('dateRangeSummary').textContent;
  if (!n && !more && byID('calendarResults').querySelector('.no-results')) {
    byID('calendarResults').querySelector('.no-results').insertAdjacentHTML('beforeend','<button data-q="reset">Browse this week</button> <button data-next>Try next week</button>');
  }
}
function nearby() {
  const status=byID('nearStatus');
  const fallback=()=>{ status.textContent='Choose your area below. Location unavailable or outside the region.';byID('regionFilter').focus(); };
  if (!navigator.geolocation) return fallback();
  status.textContent='Finding your nearest area…';
  navigator.geolocation.getCurrentPosition(({coords})=>{
    const centres=EDITION.centres;
    const [distance,area]=centres.map(([id,y,x])=>[Math.hypot((coords.latitude-y)*111,(coords.longitude-x)*84),id]).sort((a,b)=>a[0]-b[0])[0];
    if(distance>48) return fallback();
    currentRegion=area; filterEvents();
    status.textContent='Nearest area: '+byID('regionFilter').selectedOptions[0].textContent+'. Change it in Area.';
  },fallback,{timeout:8000,maximumAge:60000});
}
function bindPlanner() {
  byID('moreFilters').onclick=()=>{
    const options=byID('filterOptions');
    options.hidden=!options.hidden;
    byID('moreFilters').setAttribute('aria-expanded',String(!options.hidden));
  };
  byID('inside').onchange=e=>{insideOnly=e.target.checked;filterEvents();};
  byID('young').onchange=e=>{youngOnly=e.target.checked;filterEvents();};
  byID('installGuide').onclick=()=>isIOS()?showIOSModal():triggerInstall();
  byID('eventForm').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target);
    const body=Array.from(data,([k,v])=>k+': '+v).join('\r\n');
    if (EDITION.preview || !EDITION.email) return showToast('Email is disabled in preview.');
    location.href='mailto:'+EDITION.email+'?subject='+encodeURIComponent('New '+EDITION.name+' event')+'&body='+encodeURIComponent(body);
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('button,a');
    if(!b) return;
    const q=b.dataset.q;
    if(q==='near') return nearby();
    if(q==='reset'||b.id==='clearAll') {
      resetEventFilters();datePreset='this-week';filterEvents();byID('dayFilter').focus();
    }
    if(b.hasAttribute('data-next')) {resetEventFilters();changeDatePreset('next-week');byID('dayFilter').focus();}
    if(b.matches('.event-btn[href^="http"]')) trackPlan('organiser_click',b);
  });
}

function planningNotes(ev) {
  const fields = [['Ages',ev.ages],['Family price',ev.familyPrice],['Pram access',ev.pramAccess],
    ['Parking',ev.parking],['Wet weather',ev.rainPlan],['Last checked',ev.lastChecked]];
  return fields.filter(([,value])=>typeof value==='string' && value.trim())
    .map(([label,value])=>'<div class="meta-row"><strong>'+label+'</strong> '+escHtml(value)+'</div>').join('');
}

// Shared platform menu (also bundled independently for the directory and app).
;(() => {
  if (!document.head || !document.body || document.getElementById('platformMenu')) return;
  const app = location.pathname.startsWith('/app/');
  const bar = document.querySelector(app ? 'body > header' : '.masthead-top');
  if (!bar) return;
  const edition = JSON.parse(document.getElementById('editionConfig')?.textContent || '{}');
  if (edition.preview) return;
  const cities = ['Wellington', 'Auckland', 'Christchurch', 'Tauranga'];
  const national = 'https://whatsonnz.co.nz/';
  const guide = id => id === 'wellington' ? 'https://whatsonwellington.co.nz/' : national + id + '/';
  const style = document.createElement('style');
  style.textContent = `
    #menuToggle,#platformMenu button {appearance:none;background:none;color:var(--ink);border:0;cursor:pointer}
    #menuToggle,#platformMenu .dismiss {display:grid;place-items:center;min-height:44px;width:44px;padding:0;border-radius:50%;flex:none}
    #menuToggle {margin:0 8px 0 -6px}
    #menuToggle + * {margin-right:auto}
    #menuToggle + a {font:normal clamp(21px,6vw,27px) Georgia;letter-spacing:-.05em;color:var(--ink)}
    #menuToggle ~ #city {font-size:clamp(13px,3.7vw,16px)}
    #menuToggle:hover,#platformMenu :is(a,button):hover {background:var(--panel)}
    #platformMenu {box-sizing:border-box;position:fixed;inset:0 auto 0 0;margin:0;width:min(360px,92vw);
      height:100%;height:100dvh;max-height:none;max-width:none;border:0;overflow:auto;overscroll-behavior:contain;
      padding:calc(14px + env(safe-area-inset-top)) 22px calc(20px + env(safe-area-inset-bottom));
      color:var(--ink);background:var(--paper);font:16px/1.5 system-ui,sans-serif;box-shadow:4px 0 28px #0002}
    #platformMenu::backdrop {background:rgba(17,24,23,.48)}
    html:has(#platformMenu[open]),body:has(#platformMenu[open]) {overflow:hidden}
    #platformMenu .menuHeading {display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid}
    #platformMenu h2 {margin:0;color:inherit;font:normal 30px/1.2 Georgia,serif;letter-spacing:-.04em}
    #platformMenu .dismiss {font:normal 28px system-ui;margin-right:-8px}
    #platformMenu .row {display:flex;align-items:center;justify-content:space-between;gap:6px;box-sizing:border-box;
      width:100%;min-height:58px;padding:12px 0;border:0;border-bottom:1px solid var(--line);border-radius:0;
      color:var(--ink);text-align:left;font:550 16px/1.4 system-ui;text-decoration:none;overflow-wrap:anywhere}
    #platformMenu .row span,#platformMenu .back {color:var(--accent)}
    #platformMenu .back {min-height:46px;padding:0;font:600 15px system-ui}
    #platformMenu p {font:inherit;color:inherit;margin:16px 0}
    @media(max-width:365px){#menuToggle + .brand {font-size:21px} #menuToggle + span:not(.brand){font-size:12px}}
  `;
  document.head.append(style);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'menuToggle';
  toggle.setAttribute('aria-label','Menu');
  toggle.setAttribute('aria-haspopup','dialog');
  toggle.setAttribute('aria-controls','platformMenu');
  toggle.setAttribute('aria-expanded','false');
  toggle.innerHTML = '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h18M3 12h18M3 19h18"/></svg>';
  bar.prepend(toggle);
  const drawer = document.createElement('dialog');
  drawer.id = 'platformMenu';
  drawer.setAttribute('aria-labelledby','menuHeading');
  drawer.innerHTML = '<div class="menuHeading"><h2 id="menuHeading" tabindex="-1"></h2><button class="dismiss" aria-label="Close menu">×</button></div><div class="menuItems"></div>';
  document.body.append(drawer);
  const heading = drawer.querySelector('h2'), items = drawer.querySelector('.menuItems');
  function row(label, action, hint = '→') {
    const el = document.createElement(typeof action === 'string' ? 'a' : 'button');
    el.className = 'row';
    el.textContent = label;
    if (typeof action === 'string') el.href = action;
    else el.onclick = action;
    const end = document.createElement('span');
    end.textContent = hint;
    if (hint !== 'Current') end.setAttribute('aria-hidden','true');
    el.append(end);
    items.append(el);
    return el;
  }
  function panel(title, copy) {
    heading.textContent = title;
    items.innerHTML = '<button class="back">← Menu</button>';
    items.firstChild.onclick = () => menu(title);
    if (copy) {
      const p = document.createElement('p');
      p.textContent = copy;
      items.append(p);
    }
    heading.focus();
  }
  function locations(suggest) {
    panel(suggest ? 'Suggest an event' : 'Switch location', suggest ? 'Choose the region where the event takes place.' : '');
    for (const city of cities) {
      const id = city.toLowerCase();
      const current = !suggest && id === edition.id;
      const url = suggest ? guide(id) + '#suggest' : app ? '/app/' + id + '/' : guide(id);
      const link = row(city, current ? () => drawer.close() : url, current ? 'Current' : '→');
      if (current) link.setAttribute('aria-current','true');
    }
  }
  const form = document.getElementById('suggest');
  function showForm() {
    if (drawer.open) drawer.close();
    form.open = true;
    form.scrollIntoView({block:'start'});
    form.querySelector('input').focus({preventScroll:true});
  }
  let installedHere = false;
  window.addEventListener('appinstalled', () => {
    installedHere = true;
    drawer.querySelector('[data-menu-install]')?.remove();
  });
  function installOption() {
    if (installedHere || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return;
    // Separate city domains use the national app to keep saved outings on one origin.
    if (!document.querySelector('link[rel="manifest"]')) {
      row('Install web app', national + 'app/' + edition.id + '/?install=1', '↗');
      return;
    }
    const local = !!document.getElementById('installGuide');
    const button = row('Install web app', () => {
      drawer.close();
      if (!local) return; // install.js handles the same click on the national site.
      if (typeof deferredInstallPrompt !== 'undefined' && deferredInstallPrompt) {
        triggerInstall();
      } else if (isIOS() || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
        showIOSModal();
      } else {
        panel('Install web app', /Android/i.test(navigator.userAgent)
          ? 'In Chrome, open the ⋮ menu and choose Add to Home screen, then Install.'
          : 'In Chrome or Edge, use the install icon in the address bar or the browser menu. In Safari on Mac, choose File → Add to Dock.');
        drawer.showModal();
        toggle.setAttribute('aria-expanded','true');
      }
    }, '↓');
    button.dataset.menuInstall = '';
    if (!local) button.dataset.install = '';
  }
  function menu(previous) {
    heading.textContent = 'Menu';
    items.replaceChildren();
    row('About', form ? edition.base + '?s=about' : () => {
      panel('About','Chris, Ash and their family built What’s On NZ to help whānau find things to do together. The guide is free, with no ads or sponsorships.');
    });
    row('Contact us', () => {
      panel('Contact us','Have a question, correction or idea? Email the team and include your city.');
      const email = edition.email || 'whatsonwelly@gmail.com';
      row(email,'mailto:' + email + '?subject=' + encodeURIComponent('What’s On ' + (edition.name || 'NZ')), '↗');
    });
    row('Suggest an event', form ? showForm : edition.id ? guide(edition.id) + '#suggest' : () => locations(true));
    row('Switch location', () => locations(false));
    installOption();
    if (app || form) row('What’s On NZ',national,'↗');
    if (previous) Array.from(items.children).find(el => el.firstChild.textContent === previous)?.focus();
  }
  toggle.onclick = () => {
    menu();
    drawer.showModal();
    toggle.setAttribute('aria-expanded','true');
  };
  drawer.querySelector('.dismiss').onclick = () => drawer.close();
  drawer.onclose = () => toggle.setAttribute('aria-expanded',String(drawer.open));
  drawer.onclick = e => {
    if (e.target === drawer && e.clientX >= drawer.getBoundingClientRect().right) drawer.close();
  };
  if (form && location.hash === '#suggest') window.addEventListener('load',showForm,{once:true});
})();
