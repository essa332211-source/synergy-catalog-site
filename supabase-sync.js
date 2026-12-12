(function () {
  'use strict';
  const SB_URL = 'https://bxnthcgjqmfsbclgnohc.supabase.co';
  const SB_KEY = 'sb_publishable_Uz4sLkMCZQACedWAHDoTmg_rSTxwt1e';
  const SESSION_KEY = 'synergy_supabase_admin_session_v1';
  const BUCKET = 'synergy-catalog';
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) {}

  const style = document.createElement('style');
  style.textContent = '#sbSyncDock{position:fixed;left:12px;bottom:105px;z-index:9999;direction:rtl;font-family:inherit}#sbSyncPanel{display:none;width:min(340px,calc(100vw - 24px));margin-bottom:8px;padding:14px;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:15px;box-shadow:0 8px 32px #0003}#sbSyncPanel input{box-sizing:border-box;width:100%;margin:5px 0 9px;padding:10px;border:1px solid #cbd5e1;border-radius:9px;font:inherit}#sbSyncPanel button,#sbSyncMain{border:0;border-radius:9px;padding:9px 11px;margin:3px 2px;font:inherit;font-weight:800;cursor:pointer;background:#e2e8f0;color:#0f172a}#sbSyncPanel button.primary,#sbSyncMain{background:#0369a1;color:#fff}#sbSyncStatus{font-size:12px;line-height:1.6;margin:8px 0;color:#475569}#sbSyncMain{box-shadow:0 4px 16px #0003}';
  document.head.appendChild(style);

  const dock = document.createElement('div');
  dock.id = 'sbSyncDock';
  dock.innerHTML = '<section id="sbSyncPanel"><strong>☁️ مزامنة كتالوج سينرجي</strong><div id="sbSyncStatus">الاتصال غير مفحوص بعد.</div><div id="sbAuthFields"><input id="sbEmail" type="email" autocomplete="username" placeholder="بريد حساب الإدارة"><input id="sbPassword" type="password" autocomplete="current-password" placeholder="كلمة مرور حساب الإدارة"><button class="primary" id="sbLogin">تسجيل دخول الإدارة</button></div><div><button id="sbPull">⬇️ جلب آخر نسخة</button><button class="primary" id="sbPush">⬆️ نشر تعديلات الكتالوج</button><button id="sbLogout">تسجيل خروج</button></div><small>الكتالوج متاح للزوار، والتعديل محصور بحساب الإدارة المعتمد.</small></section><button id="sbSyncMain">☁️ مزامنة الكتالوج</button>';
  document.body.appendChild(dock);
  const adminMode = new URLSearchParams(window.location.search).get('admin') === '1' || window.location.hash === '#admin';
  if (!adminMode) dock.style.display = 'none';

  const $ = id => document.getElementById(id);
  const status = message => { const el = $('sbSyncStatus'); if (el) el.textContent = message; };
  const authFields = () => $('sbAuthFields');
  const headers = token => ({ apikey: SB_KEY, Authorization: 'Bearer ' + (token || SB_KEY), 'Content-Type': 'application/json' });
  async function request(path, options = {}) {
    const response = await fetch(SB_URL + path, { ...options, headers: { ...headers(session && session.access_token), ...(options.headers || {}) } });
    const raw = await response.text();
    let data = null; try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!response.ok) throw new Error((data && (data.message || data.msg || data.error)) || raw || ('HTTP ' + response.status));
    return data;
  }
  function showSession() {
    authFields().style.display = session && session.access_token ? 'none' : 'block';
    if (session && session.access_token) status('جلسة إدارة محفوظة. عند انتهاء صلاحيتها سجّل الدخول مجدداً.');
  }
  $('sbSyncMain').addEventListener('click', () => {
    const panel = $('sbSyncPanel');
    panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
  });

  $('sbLogin').addEventListener('click', async () => {
    const email = $('sbEmail').value.trim(), password = $('sbPassword').value;
    if (!email || !password) { status('أدخل البريد وكلمة المرور.'); return; }
    status('جارٍ التحقق من الحساب...');
    try {
      const response = await fetch(SB_URL + '/auth/v1/token?grant_type=password', {
        method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const auth = await response.json();
      if (!response.ok) throw new Error(auth.msg || auth.message || 'تعذر تسجيل الدخول');
      session = auth;
      const admins = await request('/rest/v1/catalog_admins?select=user_id&user_id=eq.' + encodeURIComponent(auth.user.id));
      if (!admins || !admins.length) {
        session = null;
        throw new Error('هذا الحساب غير مضاف إلى قائمة مديري الكتالوج.');
      }
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      showSession();
      status('تم تسجيل الدخول والتحقق من صلاحية الإدارة.');
      $('sbPassword').value = '';
    } catch (error) {
      session = null;
      sessionStorage.removeItem(SESSION_KEY);
      status('فشل الدخول: ' + error.message);
    }
  });

  $('sbLogout').addEventListener('click', () => {
    session = null;
    sessionStorage.removeItem(SESSION_KEY);
    showSession();
    $('sbPassword').value = '';
    status('تم تسجيل الخروج من المزامنة.');
  });

  async function uploadImage(data, path) {
    if (typeof data !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(data)) return data;
    const match = data.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (!match) return data;
    const mime = match[1].toLowerCase();
    const subtype = mime.split('/')[1];
    const ext = subtype === 'jpeg' ? 'jpg' : subtype;
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const objectPath = path + '.' + ext;
    const response = await fetch(SB_URL + '/storage/v1/object/' + BUCKET + '/' + objectPath, {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': mime, 'x-upsert': 'true' },
      body: bytes
    });
    if (!response.ok) throw new Error('تعذر رفع الصورة ' + objectPath + ': ' + await response.text());
    return SB_URL + '/storage/v1/object/public/' + BUCKET + '/' + objectPath;
  }

  async function externalizeImages(products) {
    const jobs = [];
    products.forEach((product, index) => {
      const id = String(product.id == null ? index : product.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (typeof product.image === 'string' && product.image.startsWith('data:image/')) {
        jobs.push(async () => { product.image = await uploadImage(product.image, 'products/' + id + '/main'); });
      }
      if (product.flavorImages && typeof product.flavorImages === 'object') {
        Object.keys(product.flavorImages).forEach(flavor => {
          if (typeof product.flavorImages[flavor] === 'string' && product.flavorImages[flavor].startsWith('data:image/')) {
            const slug = String(flavor).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 70) || 'flavor';
            jobs.push(async () => { product.flavorImages[flavor] = await uploadImage(product.flavorImages[flavor], 'products/' + id + '/flavors/' + slug); });
          }
        });
      }
    });
    let cursor = 0, completed = 0;
    async function worker() {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        await job();
        completed++;
        if (completed % 5 === 0 || completed === jobs.length) status('رفع الصور: ' + completed + ' من ' + jobs.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
    return jobs.length;
  }

  async function pullCatalog(ask = true) {
    if (ask && !confirm('سيتم استبدال بيانات المواد الحالية على هذا الجهاز بآخر نسخة سحابية. هل تريد المتابعة؟')) return false;
    status('جارٍ جلب الكتالوج من قاعدة البيانات...');
    const rows = await request('/rest/v1/catalog_state?select=payload,updated_at&id=eq.main');
    if (!rows || !rows.length) { status('لا توجد نسخة منشورة في قاعدة البيانات بعد.'); return false; }
    const products = rows[0].payload && rows[0].payload.products;
    if (!Array.isArray(products)) throw new Error('بنية بيانات قاعدة البيانات غير متوافقة.');
    const previous = currentProducts;
    currentProducts = products;
    const saved = await saveProductsList(true);
    if (!saved) {
      currentProducts = previous;
      throw new Error('فشل حفظ النسخة على هذا الجهاز؛ لم يتم اعتماد التغيير.');
    }
    if (typeof rebuildProductIndex === 'function') rebuildProductIndex();
    if (typeof buildCompanyTabs === 'function') buildCompanyTabs();
    if (typeof renderCatalog === 'function') renderCatalog();
    status('اكتمل الجلب: ' + products.length + ' مادة.');
    return true;
  }
  $('sbPull').addEventListener('click', async () => {
    try { await pullCatalog(true); } catch (error) { status('تعذر الجلب: ' + error.message); }
  });

  $('sbPush').addEventListener('click', async () => {
    if (!session || !session.access_token) { status('سجّل دخول الإدارة أولاً.'); return; }
    if (typeof currentProducts === 'undefined' || !Array.isArray(currentProducts)) { status('بيانات الكتالوج غير جاهزة.'); return; }
    if (!confirm('سيتم نشر بيانات المواد الحالية لكل زوار الكتالوج ورفع الصور الجديدة إلى التخزين السحابي. هل تريد المتابعة؟')) return;
    status('جارٍ تجهيز المواد...');
    try {
      const products = currentProducts.map(product => {
        const copy = JSON.parse(JSON.stringify(product));
        copy.orderedQty = 0;
        copy.flavorQuantities = {};
        return copy;
      });
      const imageCount = await externalizeImages(products);
      const payload = { products, version: 2, source: 'synergy-catalog', savedAt: new Date().toISOString() };
      await request('/rest/v1/catalog_state?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: 'main', payload, updated_at: new Date().toISOString(), updated_by: session.user.id })
      });
      status('تم النشر: ' + products.length + ' مادة، ومعالجة ' + imageCount + ' صورة. النسخة أصبحت متاحة للزوار.');
    } catch (error) {
      status('فشل النشر: ' + error.message);
    }
  });

  // catalog-loader.js (injected into <head> by the Pages workflow) normally
  // starts this request early. When it did not run, do the same work here:
  // render from the cached cloud catalog after at most 900ms instead of
  // blocking first paint on a slow network, and store the fresh copy for
  // the next visit. First visit (no cache) waits up to 4s, then falls back
  // to the catalog embedded in the page.
  if (!window.__synergyCloudCatalogPromise) {
    const CACHE_KEY = 'synergy_cloud_catalog_cache_v1';
    let cached = null;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(CACHE_KEY) || 'null');
      if (parsed && Array.isArray(parsed.products) && parsed.products.length) {
        cached = parsed.products;
      }
    } catch (_) {}
    const writeCache = products => {
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), products }));
      } catch (_) {
        try {
          const slim = products.map(p => (
            p && typeof p.image === 'string' && p.image.startsWith('data:')
              ? { ...p, image: '' } : p
          ));
          window.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), products: slim }));
        } catch (__) {}
      }
    };
    const fresh = fetch(SB_URL + '/rest/v1/catalog_state?select=payload&id=eq.main', {
      method: 'GET',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
      cache: 'no-cache'
    }).then(async response => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const rows = await response.json();
      const products = rows && rows[0] && rows[0].payload && rows[0].payload.products;
      if (!Array.isArray(products) || !products.length) return null;
      writeCache(products);
      return products;
    }).catch(error => {
      console.warn('Supabase catalog startup fallback:', error.message);
      return null;
    });
    const after = (ms, value) => new Promise(resolve => setTimeout(() => resolve(value), ms));
    window.__synergyCloudCatalogFreshPromise = fresh;
    window.__synergyCloudCatalogPromise = cached
      ? Promise.race([fresh.then(products => products || cached), after(900, cached)])
      : Promise.race([fresh, after(4000, null)]);
  }

  showSession();
})();