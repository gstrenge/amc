/* Builds bookmarklet.txt from exporter/amc-export.js.
   Usage: node tools/build-bookmarklet.js https://YOURNAME.github.io/amc-wrapped/ */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const site = process.argv[2] || '';
if (site && !/^https:\/\/.+\/$/.test(site)) { console.error('Site URL must start with https:// and end with /'); process.exit(1); }
let s = fs.readFileSync(path.join(root, 'exporter/amc-export.js'), 'utf8');
s = s.replace('__SITE_URL__', site);
s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, ' ').replace(/ {2,}/g, ' ').trim();
new Function(s);
fs.writeFileSync(path.join(root, 'bookmarklet.txt'), 'javascript:' + encodeURIComponent(s) + '\n');
console.log('bookmarklet.txt written (' + s.length + ' chars)' + (site ? ', handoff to ' + site : ', no site URL: download only'));
