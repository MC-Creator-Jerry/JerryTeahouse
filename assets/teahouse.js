/* ============================================================
   茶馆 · 共享脚本
   1) 统一登录态：拉 /api/me，渲染所有 [data-tea-auth] 槽位
   2) 门控： [data-tea-gate] 仅未登录显示；[data-tea-only] 仅已登录显示
   3) 仿 M365 页面编辑器：全站预载 assets/editbar.js（应用站主已保存的页面改动），
      站主额外得到浮动「更改当前页面布局」按钮（与 小蓝页 行为一致）
   4) 主题按钮：若页面有 #themeBtn 且未自带监听，则由本脚本接管
   登录走小蓝页 SSO（/api/sso/start），跨站 Cookie 无法共享，故为独立会话。
   ============================================================ */
(function () {
  'use strict';

  var state = { ready: false, user: null };
  var OWNER = 'MC-Creator-Jerry';
  var EDITBAR_VER = '20260923a';   // 改 assets/editbar.js 后同步 bump

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isAdmin() {
    var u = state.user;
    return !!(u && (u.isAdmin || u.login === OWNER));
  }

  function applyGates() {
    var on = !!state.user;
    document.querySelectorAll('[data-tea-gate]').forEach(function (el) { el.hidden = on; });
    document.querySelectorAll('[data-tea-only]').forEach(function (el) { el.hidden = !on; });
    document.querySelectorAll('[data-tea-admin]').forEach(function (el) { el.hidden = !isAdmin(); });
  }

  function avatarHtml(u) {
    var url = u.avatar_url || '';
    var name = esc(u.name || u.login || '茶客');
    var initial = esc(String(u.name || u.login || '茶').slice(0, 1));
    if (/^(https?:\/\/|\/)/.test(url)) {
      return '<img class="tea-user-avatar" src="' + esc(url) + '" alt="' + name + '" />';
    }
    return '<span class="tea-user-avatar" aria-hidden="true">' + initial + '</span>';
  }

  function render() {
    var on = !!state.user;
    document.querySelectorAll('[data-tea-auth]').forEach(function (el) {
      if (!on) {
        el.innerHTML = '<a href="#" class="tea-auth-link" data-tea-login>登录/注册</a>';
        return;
      }
      var u = state.user;
      var name = esc(u.name || u.login || '茶客');
      var t = u.login ? ('已通过小蓝页登录：' + esc(u.login)) : '已登录';
      el.innerHTML = '' +
        '<span class="tea-user-wrap" id="teaUserWrap">' +
          '<button type="button" class="tea-user-btn" data-tea-menu-toggle title="' + t + '">' +
            avatarHtml(u) +
            '<span class="tea-user-name">' + name + '</span>' +
            '<span class="tea-user-caret">▾</span>' +
          '</button>' +
          '<span class="tea-user-menu">' +
            '<a href="/profile/">👤 个人主页</a>' +
            '<a href="/settings/">⚙️ 设置</a>' +
            (isAdmin() ? '<a href="/admin/">🛡️ 管理台<span class="badge-admin">管理员</span></a>' : '') +
            '<span class="sep"></span>' +
            '<a href="#" class="danger" data-tea-logout>↩ 退出登录</a>' +
          '</span>' +
        '</span>';
    });
    applyGates();
    document.dispatchEvent(new CustomEvent('tea-auth-change', { detail: state.user }));
  }

  function notify(msg, kind) {
    var host = document.querySelector('.tea-wrap') || document.body;
    if (!host) return;
    var d = document.createElement('div');
    d.className = 'tea-notice' + (kind ? ' is-' + kind : '');
    d.innerHTML = '<span>' + esc(msg) + '</span><button type="button" aria-label="关闭">×</button>';
    d.querySelector('button').addEventListener('click', function () { d.remove(); });
    host.insertBefore(d, host.firstChild);
  }

  function readSsoError() {
    var q = new URLSearchParams(location.search);
    var v = q.get('sso');
    if (!v || v === 'ok') return null;
    var map = {
      bad_params: '登录回调参数不完整，请重试。',
      bad_state: '登录状态校验失败（可能是页面停留过久），请重新点登录。',
      not_ready: '茶馆后端尚未就绪，请联系站长。',
      not_configured: '单点登录尚未在服务端配置完成。',
      token_failed: '换取登录凭据失败，请重试；若持续失败请检查小蓝页登录状态。'
    };
    return map[v] || '登录未完成，请重试。';
  }

  function goLogin() {
    var next = location.pathname + location.search;
    location.href = '/api/sso/start?next=' + encodeURIComponent(next);
  }

  function goLogout() {
    fetch('/api/logout', { method: 'POST', credentials: 'same-origin' })
      .catch(function () {})
      .then(function () {
        state.user = null;
        render();
      });
  }

  /* ---------- 明暗主题（全站统一：页面只放 #themeBtn，逻辑在这里） ---------- */
  function syncThemeIcon() {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    btn.textContent = document.documentElement.getAttribute('data-theme') === 'dark' ? '☀️' : '🌙';
  }
  function bindTheme() {
    var btn = document.getElementById('themeBtn');
    if (!btn || btn.getAttribute('data-tea-theme-own') === '1' || btn.getAttribute('data-tea-bound') === '1') return;
    btn.setAttribute('data-tea-bound', '1');
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('tea_theme', next); } catch (err) { /* 忽略 */ }
      syncThemeIcon();
    });
    syncThemeIcon();
  }

  /* ---------- 仿 M365 页面编辑器（editbar.js） ---------- */
  function floatHost() {
    var el = document.querySelector('.tea-float');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tea-float';
      document.body.appendChild(el);
    }
    return el;
  }

  function loadEditbar() {
    if (document.querySelector('script[data-tea-editbar]')) return;
    var s = document.createElement('script');
    s.src = '/assets/editbar.js?v=' + EDITBAR_VER;
    s.async = true;
    s.setAttribute('data-tea-editbar', '1');
    s.onload = function () { injectLayoutBtn(); };
    document.head.appendChild(s);
  }

  function injectLayoutBtn() {
    if (!isAdmin()) return;
    var host = floatHost();
    if (host.querySelector('#teaLayoutBtn')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'teaLayoutBtn';
    b.className = 'is-primary';
    b.innerHTML = '✎ 更改当前页面布局';
    b.title = '进入仿 M365 编辑模式：改文字/换图/插入块（文本框·图片·视频·文件）';
    b.addEventListener('click', function () {
      if (window.XLEdit && typeof window.XLEdit.open === 'function') window.XLEdit.open();
      else notify('编辑器还在加载，请稍后重试。', 'warn');
    });
    host.appendChild(b);
  }

  /* ---------- 事件委托 ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var a = t.closest('[data-tea-login]');
    if (a) { e.preventDefault(); goLogin(); return; }

    var b = t.closest('[data-tea-logout]');
    if (b) { e.preventDefault(); goLogout(); return; }

    var toggle = t.closest('[data-tea-menu-toggle]');
    var wrap = document.getElementById('teaUserWrap');
    if (toggle && wrap) {
      e.preventDefault();
      wrap.classList.toggle('open');
      return;
    }
    if (wrap && wrap.classList.contains('open') && !t.closest('#teaUserWrap')) {
      wrap.classList.remove('open');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var wrap = document.getElementById('teaUserWrap');
      if (wrap) wrap.classList.remove('open');
    }
  });

  window.TeaAuth = {
    state: state,
    user: function () { return state.user; },
    isAdmin: isAdmin,
    isOwner: function () { return !!(state.user && state.user.login === OWNER); },
    login: goLogin,
    logout: goLogout,
    notify: notify,
    applyGates: applyGates,
    refresh: function () { return reload(); },
    isLoggedIn: function () { return !!state.user; },
    onChange: function (fn) {
      if (state.ready) fn(state.user);
      else document.addEventListener('tea-auth-ready', function () { fn(state.user); });
    }
  };

  var err = readSsoError();
  if (err) notify(err);

  render();

  function reload() {
    return fetch('/api/me', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        // /api/me 同时兼容两套结构：茶馆自有页 (loggedIn/user) 与搬来的模板页 (顶层字段)
        state.user = (d && (d.loggedIn || d.login)) ? (d.user || d) : null;
        state.ready = true;
        render();
        injectLayoutBtn();
        document.dispatchEvent(new CustomEvent('tea-auth-ready', { detail: state.user }));
        return state.user;
      })
      .catch(function () { state.ready = true; render(); return null; });
  }

  // 全站预载编辑器：所有访客都要应用站主已保存的页面改动，不只是站主
  if (document.readyState === 'complete') loadEditbar();
  else window.addEventListener('load', loadEditbar);

  bindTheme();
  reload();
})();

/* 统一登录入口：GitHub / 邮箱验证码 / 邮箱+密码（沿用小蓝页账号体系） */
(function () {
  var maskId = 'xlAllLoginMask';
  function ssoUrl() {
    return '/api/sso/start?next=' + encodeURIComponent(location.pathname + location.search);
  }
  function openMask() {
    if (document.getElementById(maskId)) return;
    var mask = document.createElement('div');
    mask.id = maskId;
    mask.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center';
    mask.innerHTML =
      '<div style="background:var(--card,#fff);color:var(--text,#222);padding:24px;border-radius:14px;width:min(380px,92vw);max-height:92vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.25)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">' +
      '<h3 style="margin:0;font-size:1.1rem">登录 / 注册</h3>' +
      '<button type="button" data-x-close style="border:0;background:transparent;font-size:1.3rem;cursor:pointer;color:inherit">×</button></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:14px">' +
      '<button type="button" data-x-tab="code" style="flex:1;padding:8px;border:0;border-radius:8px;cursor:pointer;background:var(--accent,#4f6ef7);color:#fff">邮箱验证码</button>' +
      '<button type="button" data-x-tab="pwd" style="flex:1;padding:8px;border:0;border-radius:8px;cursor:pointer;background:var(--panel,#eef2f7);color:inherit">密码登录</button>' +
      '<button type="button" data-x-tab="gh" style="flex:1;padding:8px;border:0;border-radius:8px;cursor:pointer;background:var(--panel,#eef2f7);color:inherit">GitHub</button></div>' +
      '<div style="display:flex;gap:6px;margin:0 0 14px">' +
      '<button type="button" id="xlQrEntry" style="flex:1;padding:9px;border:1px solid var(--card-border,#ddd);border-radius:8px;cursor:pointer;background:var(--panel,#eef2f7);color:inherit;font-weight:700">扫码登录</button>' +
      '<button type="button" id="xlXlEntry" style="flex:1;padding:9px;border:1px solid var(--card-border,#ddd);border-radius:8px;cursor:pointer;background:var(--panel,#eef2f7);color:inherit;font-weight:700">通过小蓝页登录</button>' +
      '</div>' +

      '<div data-x-pane="code">' +
      '<label style="display:block;margin:8px 0 4px">邮箱</label>' +
      '<input id="xlEmail" type="email" placeholder="you@example.com" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #bbb;border-radius:8px" autocomplete="email">' +
      '<button type="button" id="xlSend" style="margin-top:8px;width:100%;padding:9px;border:0;border-radius:8px;background:var(--panel,#eef2f7);color:inherit;cursor:pointer">发送验证码</button>' +
      '<label style="display:block;margin:12px 0 4px">验证码</label>' +
      '<input id="xlCode" placeholder="6 位验证码" maxlength="6" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #bbb;border-radius:8px" autocomplete="one-time-code">' +
      '<button type="button" id="xlCodeGo" style="margin-top:12px;width:100%;padding:10px;border:0;border-radius:8px;background:var(--accent,#4f6ef7);color:#fff;cursor:pointer">登录 / 注册</button></div>' +
      '<div data-x-pane="pwd" hidden>' +
      '<label style="display:block;margin:8px 0 4px">账号 / 邮箱</label>' +
      '<input id="xlAccount" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #bbb;border-radius:8px" autocomplete="username">' +
      '<label style="display:block;margin:12px 0 4px">密码</label>' +
      '<input id="xlPass" type="password" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #bbb;border-radius:8px" autocomplete="current-password">' +
      '<button type="button" id="xlPwdGo" style="margin-top:12px;width:100%;padding:10px;border:0;border-radius:8px;background:var(--accent,#4f6ef7);color:#fff;cursor:pointer">登录</button></div>' +
      '<div data-x-pane="gh" hidden>' +
      '<p style="font-size:.9rem;line-height:1.6;color:var(--muted,#666)">使用 GitHub 账号授权登录，与小蓝页共用账号体系。</p>' +
      '<button type="button" id="xlGhGo" style="width:100%;padding:10px;border:0;border-radius:8px;background:#24292f;color:#fff;cursor:pointer">使用 GitHub 登录</button></div>' +
      '<div data-x-pane="qr" hidden style="text-align:center;padding:6px 0">' +
      '<img id="xlQrImg" alt="登录二维码" style="width:196px;height:196px;background:#fff;padding:8px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.12)" />' +
      '<div id="xlQrTip" style="font-size:.82rem;color:var(--muted,#666);margin-top:10px;line-height:1.6">请用手机小蓝页扫码并在手机上确认登录</div>' +
      '</div>' +
      '<div id="xlMsg" style="min-height:20px;margin-top:10px;font-size:.85rem;color:#c33"></div></div>';
    document.body.appendChild(mask);
    // 锁定弹窗高度并垂直居中内容：以邮箱验证码页签为准，留白均匀
    try {
      var st = document.createElement('style');
      st.textContent = '[data-x-pane]:not([hidden]){display:flex!important;flex-direction:column;justify-content:center;}';
      document.head.appendChild(st);
      var codePane = mask.querySelector('[data-x-pane="code"]');
      var lockH = codePane.offsetHeight;
      Array.prototype.forEach.call(mask.querySelectorAll('[data-x-pane]'), function (p) { p.style.minHeight = lockH + 'px'; });
    } catch (e) {}
    function msg(t, ok) { var m = mask.querySelector('#xlMsg'); m.style.color = ok ? '#1d9e75' : '#c33'; m.textContent = t; }
    mask.querySelector('[data-x-close]').onclick = function () { mask.remove(); };
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.remove(); });
    var tabs = mask.querySelectorAll('[data-x-tab]');
    Array.prototype.forEach.call(tabs, function (b) {
      b.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) {
          x.style.background = x === b ? 'var(--accent,#4f6ef7)' : 'var(--panel,#eef2f7)';
          x.style.color = x === b ? '#fff' : 'inherit';
        });
        Array.prototype.forEach.call(mask.querySelectorAll('[data-x-pane]'), function (p) {
          p.hidden = p.getAttribute('data-x-pane') !== b.getAttribute('data-x-tab');
        });
        msg('', false);
      };
    });
    mask.querySelector('#xlGhGo').onclick = function () { location.href = ssoUrl(); };
    // 扫码登录 / 通过小蓝页登录
    var qrTimer = 0, qrBox = mask.querySelector('[data-x-pane="qr"]');
    function qrStop() { if (qrTimer) { clearInterval(qrTimer); qrTimer = 0; } }
    mask.querySelector('#xlXlEntry').onclick = function () {
      location.href = 'https://mc-creator-jerry-webpage.pages.dev/sso.html?next=' + encodeURIComponent(location.pathname + location.search);
    };
    mask.querySelector('#xlQrEntry').onclick = function () {
      qrStop();
      Array.prototype.forEach.call(mask.querySelectorAll('[data-x-tab]'), function (b) {
        b.style.background = 'var(--panel,#eef2f7)'; b.style.color = 'inherit';
      });
      Array.prototype.forEach.call(mask.querySelectorAll('[data-x-pane]'), function (p) { p.hidden = true; });
      qrBox.hidden = false;
      msg('正在生成二维码…', true);
      fetch('/api/qr/create', { method: 'POST', credentials: 'include' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.ok || !d.url) { msg('二维码生成失败，请重试'); return; }
          try {
            var qr = qrcode(0, 'M'); qr.addData(d.url); qr.make();
            mask.querySelector('#xlQrImg').src = qr.createDataURL(6, 4);
          } catch (e) { msg('二维码渲染失败，请刷新重试'); return; }
          mask.querySelector('#xlQrTip').innerHTML = '请用手机扫描二维码，在手机上确认登录<br/>（5 分钟内有效）';
          msg('', true);
          var tries = 0;
          qrTimer = setInterval(function () {
            if (qrBox.hidden) { qrStop(); return; }
            if (++tries > 100) { qrStop(); mask.querySelector('#xlQrTip').textContent = '二维码已过期，请重新打开'; return; }
            fetch('/api/qr/status?sid=' + encodeURIComponent(d.sid) + '&poll=' + encodeURIComponent(d.poll), { credentials: 'include' })
              .then(function (r) { return r.json(); })
              .then(function (s) {
                if (s.status === 'ok') { qrStop(); msg('登录成功', true); setTimeout(function () { location.reload(); }, 600); }
                else if (s.status === 'expired' || s.status === 'invalid') { qrStop(); mask.querySelector('#xlQrTip').textContent = '二维码已失效，请重新打开'; }
              }).catch(function () {});
          }, 1800);
        })
        .catch(function () { msg('网络错误，请重试'); });
    };
    var oldClose = mask.querySelector('[data-x-close]').onclick;
    mask.querySelector('[data-x-close]').onclick = function () { qrStop(); if (oldClose) oldClose(); };
    mask.querySelector('#xlSend').onclick = function () {
      var email = mask.querySelector('#xlEmail').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg('请输入有效的邮箱地址'); return; }
      var btn = this; btn.disabled = true; msg('发送中…', true);
      fetch('/api/email/send', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email, intent: 'login' }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (res.ok && res.d && res.d.ok) msg('验证码已发送到 ' + email + '（10 分钟内有效）', true);
          else if (res.d && res.d.error === 'too_frequent') msg('发送过于频繁，请稍后再试');
          else msg((res.d && res.d.error) || '发送失败，请重试');
        }).catch(function () { btn.disabled = false; msg('网络错误，请重试'); });
    };
    mask.querySelector('#xlCodeGo').onclick = function () {
      var email = mask.querySelector('#xlEmail').value.trim();
      var code = mask.querySelector('#xlCode').value.trim();
      if (!email || !/^\d{6}$/.test(code)) { msg('请填邮箱和 6 位验证码'); return; }
      var btn = this; btn.disabled = true; msg('验证中…', true);
      fetch('/api/email/verify', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email, code: code }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (res.ok && res.d && res.d.ok) location.reload();
          else msg((res.d && res.d.error) || '验证失败，请检查验证码');
        }).catch(function () { btn.disabled = false; msg('网络错误，请重试'); });
    };
    mask.querySelector('#xlPwdGo').onclick = function () {
      var login = mask.querySelector('#xlAccount').value.trim();
      var pass = mask.querySelector('#xlPass').value;
      if (!login || !pass) { msg('请输入账号和密码'); return; }
      var btn = this; btn.disabled = true; msg('登录中…', true);
      fetch('/api/login/password', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: login, password: pass }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (res.ok && res.d && res.d.ok) location.reload();
          else msg((res.d && res.d.error) || '登录失败，请重试');
        }).catch(function () { btn.disabled = false; msg('网络错误，请重试'); });
    };
    try { mask.querySelector('#xlEmail').focus(); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.classList && (t.classList.contains('pwd-login-btn') || t.classList.contains('bs-link') && /sso\/start/.test(t.getAttribute('href') || '') || t.classList.contains('login-btn') || t.hasAttribute && t.hasAttribute('data-tea-login'))) {
      e.preventDefault(); e.stopPropagation(); openMask();
    }
  }, true);
})();
