// Edition identity comes from the compiled page, never a visitor's query string.
const EDITION = Object.freeze(JSON.parse(document.getElementById('editionConfig').textContent));
if (!/^[a-z][a-z0-9-]*$/.test(EDITION.id) ||
    EDITION.base !== (EDITION.id === 'wellington' ? '/' : '/' + EDITION.id + '/') ||
    !location.pathname.startsWith(EDITION.base) ||
    (EDITION.preview && !['localhost','127.0.0.1','[::1]'].includes(location.hostname))) {
  throw new Error('Invalid edition configuration');
}
const EDITION_PREFIX = EDITION.id === 'wellington' ? '' : 'editions/' + EDITION.id + '/';
const DEFAULT_AREA = Object.keys(EDITION.areas)[0];

function editionCollection(db, name) {
  if (!['events','settings','siteConfig'].includes(name)) throw new Error('Unknown collection');
  return db.collection(EDITION_PREFIX + name);
}

function matchesArea(area, region) {
  return area === 'all' || (Object.hasOwn(EDITION.groups, area)
    ? EDITION.groups[area].includes(region) : region === area);
}

function belongsToEdition(event) {
  return (!event.edition || event.edition === EDITION.id) &&
    (EDITION.id === 'wellington' || Object.hasOwn(EDITION.areas, event.region));
}

// Shared Firebase client settings. Authorisation belongs in Firestore and Storage rules.
const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyCql0Pc_sSFcQSo8NDTWO29lLcXqFKFFgg",
  authDomain:        "whatsonwellington-4b7a7.firebaseapp.com",
  projectId:         "whatsonwellington-4b7a7",
  storageBucket:     "whatsonwellington-4b7a7.firebasestorage.app",
  messagingSenderId: "51704787462",
  appId:             "1:51704787462:web:b2cedc8d4c46602b814987"
};
