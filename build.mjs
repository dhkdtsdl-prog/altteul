import {createHash} from 'node:crypto';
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
// Immutable URLs let Safari reuse unchanged code even when the HTML changes.
const scripts = [];
await mkdir('dist/static',{recursive:true});
for (const name of ['supabase','cloud']) {
  const bytes = await readFile(name+'.js');
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0,20);
  const path = '/static/'+name+'-'+hash+'.js';
  await writeFile('dist'+path,bytes);
  scripts.push(path);
}
const early = scripts.map(path=>`<link rel="preload" as="script" href="${path}">`).join('') +
  '<script>window.CLOUD=' + JSON.stringify(url && key ? {url, key} : {}) + ';' +
  `window.launchConfig = (CLOUD.url ? Promise.resolve(CLOUD) :
    fetch('/config.json',{cache:'no-store'}).then(r=>r.json())).then(config=>{
      if (/^https:\\/\\/[a-z0-9-]+\\.supabase\\.co$/.test(config.url)) {
        const link=document.createElement('link');
        link.rel='preconnect'; link.href=config.url; link.crossOrigin='anonymous';
        document.head.append(link);
      }
      return config;
    }).catch(()=>null);</script>`;
const init = scripts.map(path=>`<script src="${path}"></script>`).join('');
await mkdir('dist',{recursive:true});
for (const name of ['manifest.webmanifest','sw.js','cloud.js','supabase.js',
                    'supabase-LICENSE.txt','icon-192.png','icon-512.png']) {
  await copyFile(name, 'dist/' + name);
}
await writeFile('dist/index.html', html.replace('<style>',early+'<style>').replace('<main></main>', '<main><section class="space muted" role="status">가계부를 불러오고 있어요…</section></main>').replace('<!--DEPLOY-->', init));
await writeFile('dist/_headers', '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex, nofollow\n/static/*\n  Cache-Control: public, max-age=31536000, immutable\n');
