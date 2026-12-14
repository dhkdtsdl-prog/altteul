import {mkdir, readFile, writeFile, copyFile} from 'node:fs/promises';

const url = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
  throw Error('Check SUPABASE_URL in Cloudflare Pages.');
}
if (key && !/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) {
  throw Error('Set SUPABASE_PUBLISHABLE_KEY to a public sb_publishable_ key only.');
}

const html = await readFile('index.html', 'utf8');
if (html.split('<!--DEPLOY-->').length !== 2) throw Error('Missing or duplicate deployment marker');
const init = '<script>window.CLOUD=' + JSON.stringify(url && key ? {url, key} : {}) +
  '</script><script src="/supabase.js"></script><script src="/cloud.js"></script>';
await mkdir('dist',{recursive:true});
for (const name of ['manifest.webmanifest','sw.js','cloud.js','supabase.js',
                    'supabase-LICENSE.txt','icon-192.png','icon-512.png']) {
  await copyFile(name, 'dist/' + name);
}
await writeFile('dist/index.html', html.replace('<!--DEPLOY-->', init));
await writeFile('dist/_headers', '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex, nofollow\n');
