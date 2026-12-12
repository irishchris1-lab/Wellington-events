from pathlib import Path
import re
base='https://whatsonwellington.co.nz/'
s=Path('index.html').read_text()
guides={
'this-weekend':('Things to do in Wellington with kids this weekend','Find Saturday and Sunday events across Wellington, with start times, areas and entry prices. On Sunday, see what’s still ahead.'),
'free-events':('Free Wellington events','Explore free entry this week. Check the details for optional rides, food and paid extras.'),
'rainy-day-activities':('Rainy days in Wellington','Indoor shows, workshops and exhibitions for wet days. Choose a category or area to narrow the list.'),
'school-holidays':('School holidays in Wellington','Plan a school break with local activities, library sessions and exhibitions. Check the dates against your school calendar.'),
'hutt-valley':('Hutt Valley events','Explore Upper Hutt and Lower Hutt together or choose one city in the area filter.'),
'kapiti':('Kāpiti Coast events','Find local outings along the Kāpiti Coast. Check the organiser’s page for last-minute travel and weather updates.'),
'under-fives':('Wellington with under-fives','Listings mentioning young children or all ages. Check supervision, age restrictions and pram access with the organiser.')}
for key,(title,intro) in guides.items():
 d=Path(key);d.mkdir(exist_ok=True)
 page=s.replace('<body>',f'<body data-guide="{key}">').replace('<head>','<head>\n<base href="/">').replace('Wellington Family Events |',title+' |').replace('href="'+base+'"','href="'+base+key+'/"').replace('property="og:url" content="'+base+'"','property="og:url" content="'+base+key+'/"').replace('<section id="highlights-section"',f'<div id="guideIntro"><h2 class="home-section-heading">{title}</h2>{intro} <a href="/">All events</a></div>\n<section id="highlights-section"',1)
 page=re.sub(r'((?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"',r'\g<1>'+intro+'"',page)
 (d/'index.html').write_text(page)
Path('sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{base}{k}</loc></url>\n' for k in ['']+[k+'/' for k in guides])+'</urlset>\n')
