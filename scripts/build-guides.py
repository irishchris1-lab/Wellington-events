"""Compile the live guides, or generate an isolated local multi-city preview."""
import argparse
import json
import re
import shutil
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
T = ROOT / 'templates'
CONFIGS = {p.parent.name: json.loads(p.read_text()) for p in sorted((ROOT/'editions').glob('*/config.json'))}


def render(template, **values):
    return re.sub(r'@@(\w+)@@', lambda m: values[m[1]], template)


def generate(key, cfg, out, sites, preview):
    if not re.fullmatch('[a-z][a-z0-9-]*', key) or not cfg['areas']:
        raise ValueError(key)
    if not preview and (cfg['status'] != 'live' or not cfg['origin'] or not cfg['email']):
        raise ValueError('Edition is not approved for production')
    folder = ROOT/'editions'/key
    city = cfg['name']
    base = sites[key]
    url = ('http://127.0.0.1:8090' if preview else cfg['origin']) + base
    dest = out/base.strip('/')
    (dest/'admin').mkdir(parents=True, exist_ok=True)
    if dest.resolve() != ROOT:
        for sub in ['js','css','icons']:
            if (ROOT/sub).exists():
                shutil.copytree(ROOT/sub, dest/sub, dirs_exist_ok=True, ignore=shutil.ignore_patterns('events-data.js'))
        if key == 'wellington':
            for asset in ['images','og-image.jpg']:
                if (ROOT/asset).is_dir():
                    shutil.copytree(ROOT/asset,dest/asset,dirs_exist_ok=True)
                elif (ROOT/asset).exists():
                    shutil.copy2(ROOT/asset,dest)
        else:
            if (folder/'images').exists():
                shutil.copytree(folder/'images',dest/'images',dirs_exist_ok=True)
        shutil.copy2(ROOT/'js/events-data.js' if key=='wellington' else folder/'events-data.js',dest/'js/events-data.js')
        for file in ('admin.css','admin.js'):
            shutil.copy2(ROOT/'admin'/file,dest/'admin'/file)
        if preview:
            shutil.copy2(ROOT/'scripts/local-preview.js',dest/'js/local-preview.js')
            # The offline editor is only emitted into the external preview directory.
            admin_file=dest/'admin/admin.js'
            code=re.sub(r"const ADMIN_EMAILS = .*?;", "const ADMIN_EMAILS = ['local@example.invalid'];", admin_file.read_text(), count=1)
            admin_file.write_text(code)
    guides = {
        'this-weekend': ('This weekend',f'Things to do in {city} with kids this weekend', f'Find Saturday and Sunday events across {city}, with start times, areas and entry prices. On Sunday, see what’s still ahead.'),
        'free-events': ('Free events',f'Free {city} events','Explore free entry this week. Check the details for optional rides, food and paid extras.'),
        'rainy-day-activities': ('Rainy days',f'Rainy days in {city}','Indoor shows, workshops and exhibitions for wet days. Choose a category or area to narrow the list.'),
        'school-holidays': ('School holidays',f'School holidays in {city}','Plan a school break with local activities, library sessions and exhibitions. Check the dates against your school calendar.'),
    }
    labels = dict(cfg['areas'])
    for slug,(area,label,intro) in cfg['localGuides'].items():
        if area not in labels and area not in cfg['groups']:
            raise ValueError(area)
        labels[area] = label
        guides[slug] = (label,label+' events',intro)
    guides['under-fives'] = ('Under fives',f'{city} with under-fives','Listings mentioning young children or all ages. Check supervision, age restrictions and pram access with the organiser.')
    def options(areas):
        return '\n      '.join(f'<option value="{k}">{escape(v)}</option>' for k,v in areas.items())
    def link(k):
        origin=CONFIGS[k]['origin']
        return ('' if preview or cfg['origin']==origin else origin)+sites[k]
    def switch(admin):
        if admin:
            # Only navigate between editors. Never change a running editor's database.
            choices = []
            for k, info in sorted(CONFIGS.items(), key=lambda item: item[1]['name']):
                if info['status'] not in ('preview', 'live'):
                    continue
                live = info['status']=='live'
                origin = info['origin'] if live else f'https://whats-on-{k}-preview.irishchris.chatgpt.site'
                url = ('' if preview else origin) + info['base'] + 'admin/'
                selected = ' selected' if k==key else ''
                label = escape(info['name']) + (' · Live' if live and not preview else ' · Preview')
                choices.append(f'<option value="{escape(url)}"{selected}>{label}</option>')
            return ''.join(choices)
        if len(sites)==1:
            return ''
        links = ''.join(f'<a href="{link(k)}"'+(' aria-current="page"' if k==key else '')+f'>{CONFIGS[k]["name"]}</a>' for k,path in sites.items())
        return '<nav class="edition-links" aria-label="Choose city">'+('Local preview · ' if preview else '')+links+'</nav>'
    def partial(name):
        p=folder/(name+'.html')
        return p.read_text() if p.exists() else ''
    runtime = {k:cfg[k] for k in ['name','areas','groups','centres','email']}
    runtime.update(id=key,base=base,preview=preview,localGuides={k:v[0] for k,v in cfg['localGuides'].items()})
    config = '<script type="application/json" id="editionConfig">'+json.dumps(runtime,ensure_ascii=False).replace('<',r'\u003c')+'</script>'
    def scripts(page,prefix):
        if preview:
            page=re.sub(r'<script src="https://www.gstatic.com/firebasejs/[^"]+"></script>','',page)
            page=page.replace('<head>','<head>\n<meta name="robots" content="noindex,nofollow">',1)
            page=re.sub(r"<script>\s+if \('serviceWorker' in navigator\).*?</script>",'',page,flags=re.S)
        tag=f'<script src="{prefix}js/edition.js"></script>'
        return page.replace(tag,config+'\n'+tag+(f'\n<script src="{prefix}js/local-preview.js"></script>' if preview else ''))
    home=render((T/'home.html').read_text(),name=city,label=cfg['label'],url=url,base=base,
        head='',email=cfg['email'] or 'preview@example.invalid',
        analytics=render((T/'analytics.html').read_text(),measurement=cfg['analytics'],cityId=key) if cfg['analytics'] and not preview else '',
        instagram=render((T/'instagram.html').read_text(),name=city,instagramId=cfg['instagram']) if cfg['instagram'] else '',
        guides='<nav class="guides" aria-label="Family guides">'+''.join(f'<a href="{base}{k}/">{v[0]}</a>' for k,v in guides.items())+'</nav>',
        coverage=', '.join(cfg['areas'].values()), areas=options(labels), switch=switch(False),
        season=partial('season'), hat=partial('hat'), keywords=partial('keywords'),
        socialImage=partial('socialImage'),twitter=f'<meta name="twitter:image" content="{url}og-image.jpg">' if partial('socialImage') else '',
        favicon='icons/wellington-profile-48.png' if key=='wellington' else 'icons/favicon-32.png')
    home=scripts(home,'')
    if key != 'wellington':
        home=home.replace('Thursday%20picks%20signup',city+'%20Thursday%20picks%20signup').replace('Listing%20correction',city+'%20listing%20correction')
    if preview:
        home=home.replace('href="mailto:', 'aria-disabled="true" data-preview-mail="mailto:')
    home=re.sub(r'(?m)^[ \t]+$', '', home)
    (dest/'index.html').write_text(home)
    admin=render((T/'admin.html').read_text(),name=city,areas=options(cfg['areas']),venue=cfg['venue'],
        defaultLabel=next(iter(cfg['areas'].values())),switch=switch(True))
    if preview:
        admin=admin.replace('onclick="signOut()">Sign out', 'onclick="location.href=\'../\'">Exit preview')
        admin=admin.replace('Changes are saved to Firestore and appear on the public site immediately.', 'Local changes stay in this browser.')
        admin=admin.replace('Sign in with Google','Local preview').replace('onclick="signIn()"','disabled')
    (dest/'admin/index.html').write_text(re.sub(r'(?m)^[ \t]+$', '', scripts(admin,'../')))
    for slug,(_,title,intro) in guides.items():
        d=dest/slug
        d.mkdir(exist_ok=True)
        page=home.replace('<body>',f'<body data-guide="{slug}">').replace('<head>',f'<head>\n<base href="{base}">')
        page=page.replace(city+' Family Events |',title+' |').replace(f'href="{url}"',f'href="{url}{slug}/"').replace(f'property="og:url" content="{url}"',f'property="og:url" content="{url}{slug}/"')
        page=page.replace('<section id="highlights-section"',f'<div id="guideIntro"><h2 class="home-section-heading">{title}</h2>{intro} <a href="{base}">All events</a></div>\n<section id="highlights-section"',1)
        page=re.sub(r'((?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"',lambda m:m[1]+escape(intro)+'"',page)
        (d/'index.html').write_text(page)
    urls=[url]+[url+k+'/' for k in guides]
    (dest/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{u}</loc></url>\n' for u in urls)+'</urlset>\n')
    if dest.resolve()!=ROOT and not preview and key=='wellington':
        for source in ['CNAME','favicon.ico','robots.txt','manifest.json','sw.js','admin/migrate.html','events.json','venues.json']:
            if (ROOT/source).is_file():
                shutil.copy2(ROOT/source,dest/source)
    elif dest.resolve()!=ROOT:
        manifest=json.loads((ROOT/'manifest.json').read_text())
        manifest.update(name="What's On "+city,short_name=city,description='Family events in '+city,start_url=base,scope=base)
        (dest/'manifest.json').write_text(json.dumps(manifest,indent=2))
        if not preview:
            (dest/'sw.js').write_text((ROOT/'sw.js').read_text().replace("'wow-wellington-",f"'wow-{key}-").replace("'/","'"+base))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--release',type=Path,help='Build deployment folders by hostname, live editions only.')
    mode.add_argument('--preview',type=Path,help='New empty directory outside the repository. No live services.')
    args=parser.parse_args()
    preview=bool(args.preview)
    target=args.preview or args.release
    out=target.resolve() if target else ROOT
    if target and (out.is_relative_to(ROOT) or out.exists() and any(out.iterdir())):
        parser.error('Use an empty directory outside the repository')
    sites={k:v['base'] for k,v in CONFIGS.items() if preview or v['status']=='live'}
    if len(set(sites.values()))!=len(sites) or sites.get('wellington')!='/' or any(path!='/' and path!='/'+k+'/' for k,path in sites.items()):
        parser.error('Invalid or duplicate edition path')
    for key in sites:
        cfg=CONFIGS[key]
        origin=cfg['origin']
        if not preview and not re.fullmatch(r'https://[a-z0-9][a-z0-9.-]*[a-z0-9]',origin or ''):
            parser.error('Missing or invalid HTTPS host')
        if not target and key!='wellington':
            continue  # The repository root is always the Wellington edition.
        dest=out/origin[8:] if args.release else out
        generate(key,cfg,dest,sites,preview)
    if args.release:
        for host in out.iterdir():
            if (host/'index.html').exists():
                continue
            links=''.join(f'<li><a href="{CONFIGS[k]["origin"]}{base}">{CONFIGS[k]["name"]}</a></li>' for k,base in sites.items())
            (host/'index.html').write_text('<!DOCTYPE html><html lang="en-NZ"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>What’s On New Zealand</title><h1>What’s On New Zealand</h1><ul>'+links+'</ul></html>')
            (host/'robots.txt').write_text('User-agent: *\n'+''.join(f'Disallow: {base}admin/\nSitemap: https://{host.name}{base}sitemap.xml\n' for k,base in sites.items() if CONFIGS[k]['origin']=='https://'+host.name))
    if preview:
        (out/'robots.txt').write_text('User-agent: *\nDisallow: /\n')
