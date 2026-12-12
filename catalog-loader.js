// Early cloud-catalog loader.
//
// Injected into <head> by the Pages workflow so the Supabase request starts
// while the (large) catalog page is still downloading/parsing, instead of
// only after supabase-sync.js runs at the end of <body>.
//
// Behaviour:
// - A cached copy of the last cloud catalog is kept in localStorage.
// - On repeat visits we wait at most 900ms for a fresh copy; if the network
//   is slower than that, the page renders from cache immediately and the
//   fresh copy is stored for the next visit. No 5-second loading screen and
//   no mid-session catalog swap.
// - On a first visit (no cache) we wait up to 4s for the cloud copy, then
//   fall back to the catalog embedded in the page.
(function () {
  'use strict';
  if (window.__synergyCloudCatalogPromise) return;

  var SB_URL = 'https://bxnthcgjqmfsbclgnohc.supabase.co';
  var SB_KEY = 'sb_publishable_Uz4sLkMCZQACedWAHDoTmg_rSTxwt1e';
  var CACHE_KEY = 'synergy_cloud_catalog_cache_v1';

  function readCache() {
    try {
      var raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      var products = parsed && parsed.products;
      return Array.isArray(products) && products.length ? products : null;
    } catch (_) {
      return null;
    }
  }

  function writeCache(products) {
    try {
      window.localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ savedAt: Date.now(), products: products })
      );
    } catch (_) {
      // Quota or private-mode failure: retry without embedded data: images,
      // which are by far the largest part of the payload.
      try {
        var slim = products.map(function (p) {
          if (p && typeof p.image === 'string' && p.image.indexOf('data:') === 0) {
            var copy = {};
            for (var k in p) copy[k] = p[k];
            copy.image = '';
            return copy;
          }
          return p;
        });
        window.localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ savedAt: Date.now(), products: slim })
        );
      } catch (__) {}
    }
  }

  var cached = readCache();

  var fresh = fetch(SB_URL + '/rest/v1/catalog_state?select=payload&id=eq.main', {
    method: 'GET',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
    cache: 'no-cache'
  })
    .then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    })
    .then(function (rows) {
      var products = rows && rows[0] && rows[0].payload && rows[0].payload.products;
      if (!Array.isArray(products) || !products.length) return null;
      writeCache(products);
      return products;
    })
    .catch(function (error) {
      if (window.console) console.warn('Supabase catalog startup fallback:', error.message);
      return null;
    });

  function after(ms, value) {
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(value); }, ms);
    });
  }

  window.__synergyCloudCatalogFreshPromise = fresh;
  window.__synergyCloudCatalogPromise = cached
    ? Promise.race([
        fresh.then(function (products) { return products || cached; }),
        after(900, cached)
      ])
    : Promise.race([fresh, after(4000, null)]);
})();
