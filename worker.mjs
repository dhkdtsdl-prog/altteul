// Static files are served by Workers Assets before this handler.
export default {
  fetch(request, env) {
    if (new URL(request.url).pathname !== '/config.json') return new Response('Not found', {status:404});
    const url = env.SUPABASE_URL?.trim().replace(/\/$/, '');
    const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
    const ok = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && /^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key);
    return Response.json(ok ? {url,key} : {}, {status:ok?200:503,headers:{'Cache-Control':'no-store'}});
  }
};
