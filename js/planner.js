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
  if (guideKey === 'hutt-valley') currentRegion = 'hutt';
  if (guideKey === 'kapiti') currentRegion = 'kapiti';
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
  history.replaceState(null,'','/');
  document.querySelector('link[rel=canonical]').href = location.origin + '/';
  document.querySelector('meta[property="og:url"]').content = location.origin + '/';
}
function trackPlan(name, el) {
  const card = el?.closest('[data-event-id]');
  if (typeof gtag === 'function') gtag('event',name,{
    item_id:card?.dataset.eventId, area:currentRegion, category:currentCategory,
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
function toolsHTML(ev,day) {
  const calendar = day && sessionFor(ev,day) ? '<button class="addDate" data-day="'+escHtml(day)+'">Add to calendar</button>' : '';
  const subject = encodeURIComponent('Correction for '+ev.title);
  return calendar+'<a class="fix" href="mailto:whatsonwelly@gmail.com?subject='+subject+'">Report a change</a><button class="joinLink">Get Thursday picks</button>';
}
function exportDate(ev,day,el) {
  const p=sessionFor(ev,day);
  if (!p) return showToast('This session has ended.');
  const stamp=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
  const clean=value=>String(value).replace(/[\\;,]/g,'\\$&').replace(/\r\n?|\n/g,'\\n');
  const url = canonicalEventUrl(eventSlug(ev));
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Whats On Wellington//Guide//EN','BEGIN:VEVENT',
    'UID:'+eventSlug(ev)+'-'+day+'@whatsonwellington.co.nz','DTSTAMP:'+stamp(Date.now()),'SUMMARY:'+clean(ev.title),
    'LOCATION:'+clean(ev.venue||''),'URL:'+url,'DESCRIPTION:'+clean((ev.time||'Check organiser for times')+' '+url)];
  if (p.opening) {
    const start=aucklandInstant(day,p.opening,false);
    lines.push('DTSTART:'+stamp(start));
    if(p.closing && p.expiry(day)>start) lines.push('DTEND:'+stamp(p.expiry(day)));
  } else lines.push('DTSTART;VALUE=DATE:'+day.replaceAll('-',''));
  lines.push('END:VEVENT','END:VCALENDAR','');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}));
  link.download=eventSlug(ev)+'.ics';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  trackPlan('calendar_add',el);
}
function syncPlanner() {
  byID('inside').checked=insideOnly;
  byID('young').checked=youngOnly;
  const active={today:datePreset==='custom' && customRange.start===currentToday && customRange.end===currentToday,
    weekend:datePreset==='weekend',free:maxPriceLevel===0,indoor:insideOnly};
  document.querySelectorAll('[data-q]').forEach(b=>{
    if (b.dataset.q in active) b.setAttribute('aria-pressed',String(active[b.dataset.q]));
    if (b.dataset.q==='reset') b.hidden=!(datePreset!=='this-week'||insideOnly||youngOnly||currentRegion!=='all'||currentCategory!=='all'||maxPriceLevel<3);
  });
  document.querySelectorAll('[data-price]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.price===maxPriceLevel)));
}
function countResults(unknown) {
  const n=byID('calendarResults').querySelectorAll('.guide-row').length;
  const more=byID('onNowResults').children.length;
  const picksLink=document.querySelector('[data-jump="highlights-section"]');
  picksLink.hidden=byID('highlights-section').hidden;
  document.querySelector('[data-jump="onNowEvents"]').hidden=!more;
  byID('resultCount').textContent = byID('dateRangeSummary').textContent+' · '+n+' upcoming · '+more+' on now';
  byID('budgetNote').hidden=!unknown;
  byID('budgetNote').textContent=unknown+' with unconfirmed prices hidden. Select Any price to include them.';
  if (!n && !more && document.activeElement?.closest('#section-events')) trackPlan("zero_results");
  if (guideKey==='this-weekend') document.title='Wellington with kids this weekend | '+byID('dateRangeSummary').textContent;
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
    const centres=[['wellington',-41.29,174.78],['lower-hutt',-41.21,174.91],['upper-hutt',-41.12,175.07],['porirua',-41.13,174.84],['kapiti',-40.91,175.01],['wairarapa',-41.08,175.46],['wairarapa',-40.95,175.66]];
    const [distance,area]=centres.map(([id,y,x])=>[Math.hypot((coords.latitude-y)*111,(coords.longitude-x)*84),id]).sort((a,b)=>a[0]-b[0])[0];
    if(distance>48) return fallback();
    currentRegion=area; filterEvents();
    status.textContent='Nearest area: '+byID('regionFilter').selectedOptions[0].textContent+'. Change it in Area.';
  },fallback,{timeout:8000,maximumAge:60000});
}
function bindPlanner() {
  byID('inside').onchange=e=>{insideOnly=e.target.checked;filterEvents();};
  byID('young').onchange=e=>{youngOnly=e.target.checked;filterEvents();};
  byID('installGuide').onclick=()=>isIOS()?showIOSModal():triggerInstall();
  byID('eventForm').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target);
    const body=Array.from(data,([k,v])=>k+': '+v).join('\r\n');
    location.href='mailto:whatsonwelly@gmail.com?subject=New%20Wellington%20event&body='+encodeURIComponent(body);
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('button,a');
    if(!b) return;
    const q=b.dataset.q;
    if(q==='near') return nearby();
    if(q==='reset'||b.id==='clearAll') {
      resetEventFilters();datePreset='this-week';filterEvents();byID('dayFilter').focus();
    } else if(q) {
      const pressed=b.getAttribute('aria-pressed')==='true';
      if(q==='free') maxPriceLevel=pressed?3:0;
      if(q==='indoor') insideOnly=!insideOnly;
      if(q==='today'||q==='weekend') {
        datePreset=pressed?'this-week':q==='today'?'custom':'weekend';
        customRange={start:currentToday,end:currentToday};
      }
      filterEvents();
    }
    if(b.hasAttribute('data-next')) {resetEventFilters();changeDatePreset('next-week');byID('dayFilter').focus();}
    if(b.dataset.price!==undefined) {maxPriceLevel=Number(b.dataset.price);filterEvents();}
    if(b.dataset.slide!==undefined && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const track=byID('highlightsTrack');
      const card=track.children[Number(b.dataset.slide)];
      track.scrollLeft=Number(b.dataset.slide)*track.clientWidth;
      if(card.getAttribute('aria-expanded')==='false') card.click();
      byID('highlightsDetails').scrollIntoView({block:'nearest'});
    }
    if(b.matches('.event-btn[href^="http"]')) trackPlan('organiser_click',b);
    if(b.matches('.addDate')) {
      const id=b.closest('[data-event-id]').dataset.eventId;
      const ev=calendarEvents.find(x=>eventSlug(x)===id);
      if(ev) exportDate(ev,b.dataset.day,b);
    }
    if(b.matches('.joinLink')) {
      const join=byID('join');
      if(currentSection==='event') byID('eventDetail').after(join);
      join.open=true;join.querySelector('summary').focus();join.scrollIntoView({block:'center'});
    }
  });
}

function planningNotes(ev) {
  const fields = [['Ages',ev.ages],['Family price',ev.familyPrice],['Pram access',ev.pramAccess],
    ['Parking',ev.parking],['Wet weather',ev.rainPlan],['Last checked',ev.lastChecked]];
  return fields.filter(([,value])=>typeof value==='string' && value.trim())
    .map(([label,value])=>'<div class="meta-row"><strong>'+label+'</strong> '+escHtml(value)+'</div>').join('');
}
