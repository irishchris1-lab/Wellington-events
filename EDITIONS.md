# Local editions

Wellington is the only public edition. Tauranga is a local preview. No domain or Firebase rule change is needed to preview. The repository is public. Never commit private submissions, secrets or unpublished organiser data.

## Change a shared page
Edit templates/home.html or templates/admin.html, shared js/ or css/, and the appropriate editions/<city>/config.json. Run these commands from the repository root with Node 20+ and Python 3.10+.

    python3 scripts/build-guides.py
    node scripts/validate.js

Commit the regenerated Wellington pages with their templates. The validation job compares the generated release against the committed pages and tests two editions with the same record IDs. Run node scripts/test-editions.js to check just the editions.

## Test locally
Choose an empty directory outside the repository.

    python3 scripts/build-guides.py --preview ../guide-preview
    python3 -m http.server 8090 --bind 127.0.0.1 --directory ../guide-preview

Use http://127.0.0.1:8090/tauranga/admin/ or /admin/ to switch cities. Data is browser-local and persists on this origin. Do not serve preview output publicly. There is no actual login, cloud upload, email send or production analytics in this build. Use a permitted HTTPS image URL for a test pick. Only public active events with an eligible image can be featured. Never put preview data into the live database by copying browser storage.

## Event intake
Wellington continues to use js/events-data.js, events, siteConfig/about, settings/hiddenStatics and event-images/. Other cities use editions/<city>/events-data.js in the source tree and editions/<city>/ as the Firestore and Storage prefix. Each edition stores weeklyPicks by Monday in its own siteConfig/about document. Do not rename public IDs or move Wellington data. Static artwork belongs under the edition's images/ directory for new cities.

For Dot or manual JSON intake, include edition, region, title, date, location, time, description and the official url. Tauranga requires edition "tauranga". Use a region key from the edition config, e.g. "papamoa". Imports are drafts. Review the source, schedule, image rights and price before publication. A reviewed event can be starred for its occurrence week. No automatic agent publishing or social sends are enabled.

## Release gates
Keep status at preview until an owner approves launch. Configure a verified HTTPS origin, contacts, branding, analytics, local sources, an editor and lawful artwork. Test Firebase rules separately with the emulator before allowing a second live edition. Restrict reads to active public listings and public settings, and writes by authenticated edition membership. Deny cross-edition edits, unauthorised uploads and public draft access. Client routing is not authorisation. Verify authorised domains for sign-in, including admin if deployed on another origin.

    python3 scripts/build-guides.py --release ../release-output

This emits one folder per live hostname. Wellington keeps its root and /?e= links. New cities use /<city>/ and /<city>/admin/. A separate national hostname gets a city chooser and links back to Wellington. Deploy each hostname from the same validated revision. Only Wellington has a hosting target today. Add deployment and rollback for any new host before enabling links. Verify DNS, redirects, canonical URLs, consent, budgets and picks after publishing. Roll back the application by redeploying the last working revision, without rolling back live records.
