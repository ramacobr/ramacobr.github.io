/*
 * Page of the links shared by WoW Pocket: https://<domain>/l/?kind=...
 *
 * With the app installed, iOS (Universal Links) and Android (App Links) open the app
 * before this page loads. When it does load (app not installed, link opened inside an
 * in-app browser, or on a computer) it:
 *  - Android: hands the link to the app via an intent:// URL, falling back to the website;
 *  - iOS: with Universal Links set up, forwards to the website; without them it can't tell
 *    whether the app is there, so it shows both buttons;
 *  - desktop: forwards to the website.
 * Websites open in the language of the receiver's device.
 *
 * `resolve()` is pure so tests/linksite.test.ts can check it against the app's own code.
 * Every URL is rebuilt from validated params: the page never redirects to an
 * arbitrary address taken from the query string.
 */
(function (root) {
  'use strict';

  const SLUG = /^[a-z][a-z-]*$/;
  const SECTION = /^[a-z][a-z0-9-]*$/;

  function isItemListPath(path) {
    return /^\/items(?:[=/?]|$)/.test(path) && !/[\s<>"'\\]/.test(path) && path.indexOf('//') === -1;
  }

  const REGION = /^(us|eu|kr|tw|cn)$/;
  // Letters of any alphabet, digits, apostrophe and hyphen: a single path segment.
  const NAME = /^[^\s/\\?#<>"%&=.]{1,60}$/;

  /** App language key for the first browser language the app knows. */
  function language(langs, cfg) {
    for (const raw of langs || []) {
      const tag = String(raw).toLowerCase();
      const base = tag.split('-')[0];
      if (base === 'es') return tag === 'es' || tag === 'es-es' ? 'es' : 'mx';
      if (base === 'zh') return /tw|hk|mo|hant/.test(tag) ? 'tw' : 'cn';
      if (Object.prototype.hasOwnProperty.call(cfg.locales, base)) return base;
    }
    return '';
  }

  /** Items, characters, talents and news. Lists are below. */
  function resolveContent(q, kind, cfg, versionKey, prefix, lang) {
    const blizzard = 'https://worldofwarcraft.blizzard.com/' + (cfg.blizzard[lang] || 'en-us');
    const localePrefix = cfg.locales[lang] ? '/' + cfg.locales[lang] : '';
    if (kind === 'entity') {
      const type = q.get('type') || '';
      const id = q.get('id') || '';
      if (!SLUG.test(type) || !/^[1-9]\d{0,11}$/.test(id)) return null;
      return { keep: ['type', 'id'], web: 'https://www.wowhead.com' + prefix + localePrefix + '/' + type + '=' + id };
    }
    if (kind === 'character') {
      const region = q.get('region') || '';
      const realm = q.get('realm') || '';
      const name = q.get('name') || '';
      const flavor = Object.prototype.hasOwnProperty.call(cfg.armory, versionKey) ? cfg.armory[versionKey] : '';
      if (!REGION.test(region) || !NAME.test(realm) || !NAME.test(name) || !flavor) return null;
      const who = versionKey === 'forever' ? encodeURIComponent((name + '-' + realm).toLowerCase()) : encodeURIComponent(realm) + '/' + encodeURIComponent(name.toLowerCase());
      return { keep: ['region', 'realm', 'name'], web: blizzard + '/' + flavor + '/' + region + '/armory/character/' + who };
    }
    if (kind === 'talents') {
      const cls = q.get('cls') || '';
      const code = q.get('code') || '';
      const stamp = q.get('stamp') || '';
      if (!SLUG.test(cls) || !/^[0-9-]{0,130}$/.test(code) || !/^[a-z]{0,20}$/.test(stamp) || !prefix) return null;
      return { keep: ['cls', 'code'], web: 'https://www.wowhead.com' + prefix + localePrefix + '/talent-calc/' + cls + (code ? '/' + stamp + code : '') };
    }
    const article = (q.get('article') || '').match(/^(blizzard|wowhead):(\d{1,12})$/);
    if (kind !== 'news' || !article) return null;
    return { keep: ['article'], web: article[1] === 'wowhead' ? 'https://www.wowhead.com/news=' + article[2] : blizzard + '/news/' + article[2] };
  }

  function resolve(search, cfg, langs) {
    const q = new URLSearchParams(search);
    const kind = q.get('kind');
    const filter = (q.get('filter') || '').trim();
    let title = (q.get('title') || '').trim().slice(0, 120);
    const versionKey = q.get('version') || 'retail';
    const version = Object.prototype.hasOwnProperty.call(cfg.versions, versionKey) ? cfg.versions[versionKey] : null;
    const given = q.get('locale') || '';
    if (!version || (given && !Object.prototype.hasOwnProperty.call(cfg.locales, given))) return null;
    // The receiver's language; older links also carry the sender's.
    const localeKey = language(langs, cfg) || given;
    const hasLocale = !!localeKey;

    if (kind === 'entity' || kind === 'character' || kind === 'talents' || kind === 'news') {
      const r = resolveContent(q, kind, cfg, versionKey, version.prefix ? '/' + version.prefix : '', localeKey);
      if (!r) return null;
      const params = new URLSearchParams({ kind: kind });
      r.keep.forEach(function (k) {
        if (q.get(k)) params.set(k, q.get(k));
      });
      if (kind !== 'news') params.set('version', versionKey);
      return finish(cfg, 'l/', params.toString(), r.web, title || 'WoW Pocket', kind === 'news' ? '' : version.label);
    }

    const base = 'https://www.wowhead.com' + (version.prefix ? '/' + version.prefix : '') + (hasLocale && cfg.locales[localeKey] ? '/' + cfg.locales[localeKey] : '');
    const app = new URLSearchParams();
    app.set('kind', kind || '');
    let wowhead;
    let label;

    if (kind === 'related') {
      const type = q.get('type') || '';
      const id = Number(q.get('id'));
      const section = q.get('section') || '';
      if (!SLUG.test(type) || !Number.isInteger(id) || id <= 0 || !SECTION.test(section)) return null;
      app.set('type', type);
      app.set('id', String(id));
      app.set('section', section);
      wowhead = base + '/' + type + '=' + id + '#' + section;
      label = 'WoW Pocket';
    } else if (kind === 'items') {
      const path = q.get('path') || '';
      if (!isItemListPath(path)) return null;
      app.set('path', path);
      wowhead = base + path;
      label = 'WoW Pocket';
    } else if (kind === 'search') {
      const text = (q.get('q') || '').trim();
      if (!text) return null;
      app.set('q', text);
      wowhead = base + '/search?q=' + encodeURIComponent(text);
      label = 'WoW Pocket';
      title = title || '“' + text + '”';
    } else {
      return null;
    }

    if (filter) app.set('filter', filter);
    app.set('version', versionKey);
    if (given) app.set('locale', given);
    if (title && kind !== 'search') app.set('title', title);

    const host = kind === 'search' ? 'search' : 'list';
    return finish(cfg, host, app.toString(), wowhead, title || label, version.label + (filter ? ' · “' + filter + '”' : ''));
  }

  function finish(cfg, host, query, web, title, subtitle) {
    return {
      title: title,
      subtitle: subtitle,
      appUrl: cfg.scheme + '://' + host + '?' + query,
      webUrl: web,
      intentUrl:
        'intent://' + host + '?' + query + '#Intent;scheme=' + cfg.scheme + ';package=' + cfg.androidPackage +
        ';S.browser_fallback_url=' + encodeURIComponent(web) + ';end',
    };
  }

  function platform(ua) {
    if (/android/i.test(ua)) return 'android';
    if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && root.navigator && root.navigator.maxTouchPoints > 1)) return 'ios';
    return 'desktop';
  }

  root.WowPocketLink = { resolve: resolve, platform: platform, language: language };

  if (typeof document === 'undefined') return;

  const TEXTS = {
    pt: {
      open: 'Abrir no WoW Pocket',
      web: 'Ver no navegador',
      android: 'Abrindo o app… Sem o WoW Pocket instalado, o link abre no navegador.',
      ios: 'Com o WoW Pocket instalado, toque em “Abrir no WoW Pocket”.',
      forward: 'Abrindo no navegador…',
      invalid: 'Link inválido',
      invalidText: 'Este link não é válido.',
    },
    en: {
      open: 'Open in WoW Pocket',
      web: 'View in browser',
      android: 'Opening the app… Without WoW Pocket installed, the link opens in the browser.',
      ios: 'If you have WoW Pocket installed, tap “Open in WoW Pocket”.',
      forward: 'Opening in the browser…',
      invalid: 'Invalid link',
      invalidText: 'This link is not valid.',
    },
    es: {
      open: 'Abrir en WoW Pocket',
      web: 'Ver en el navegador',
      android: 'Abriendo la app… Sin WoW Pocket instalado, el enlace se abre en el navegador.',
      ios: 'Si tienes WoW Pocket instalado, toca “Abrir en WoW Pocket”.',
      forward: 'Abriendo en el navegador…',
      invalid: 'Enlace no válido',
      invalidText: 'Este enlace no es válido.',
    },
  };

  const cfg = JSON.parse(document.getElementById('wp-config').textContent);
  const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  const lang = language(langs, cfg);
  const text = TEXTS[lang === 'mx' ? 'es' : lang] || TEXTS.en;
  const link = resolve(location.search, cfg, langs);
  const $ = function (id) {
    return document.getElementById(id);
  };
  document.documentElement.lang = text === TEXTS.pt ? 'pt-BR' : text === TEXTS.es ? 'es' : 'en';

  if (!link) {
    $('title').textContent = text.invalid;
    $('error-text').textContent = text.invalidText;
    $('error').hidden = false;
    return;
  }

  document.title = link.title + ' · WoW Pocket';
  $('title').textContent = link.title;
  $('subtitle').textContent = link.subtitle;
  $('open-app').textContent = text.open;
  $('open-web').textContent = text.web;
  $('open-web').href = link.webUrl;
  $('actions').hidden = false;

  const forward = function (delay) {
    $('hint').textContent = text.forward;
    setTimeout(function () {
      location.replace(link.webUrl);
    }, delay);
  };

  const os = platform(navigator.userAgent);
  if (os === 'android') {
    $('open-app').href = link.intentUrl;
    $('hint').textContent = text.android;
    location.replace(link.intentUrl);
  } else if (os === 'ios') {
    $('open-app').href = link.appUrl;
    if (cfg.universalLinks === 'yes') forward(2500);
    else $('hint').textContent = text.ios;
  } else {
    $('open-app').hidden = true;
    forward(1200);
  }
})(typeof window !== 'undefined' ? window : globalThis);
