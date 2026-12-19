/* 平安街区 / 仅保存本机显示偏好，浅色与深色切换。 */
(() => {
  'use strict';
  const key = 'ja.display.v1';
  const root = document.documentElement;
  const sun = '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.1m0 15.8V22M2 12h2.1m15.8 0H22M4.93 4.93l1.49 1.49m11.16 11.16 1.49 1.49M4.93 19.07l1.49-1.49M17.58 6.42l1.49-1.49"/>';
  const moon = '<path d="M20.5 14.2a9 9 0 0 1-10.7-11 9.2 9.2 0 1 0 10.7 11Z"/>';
  let dark = false;
  try { dark = localStorage.getItem(key) === 'dark'; } catch {}
  function label(button) {
    const target = dark ? '浅色' : '深色';
    button.setAttribute('aria-label', '切换到' + target + '模式');
    button.title = '切换到' + target + '模式';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (dark ? sun : moon) + '</svg><span>' + target + '</span>';
  }
  function apply() {
    root.dataset.appearance = dark ? 'dark' : 'light';
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.content = dark ? '#101622' : '#ffffff');
    document.querySelectorAll('.pa-theme').forEach(label);
  }
  function mount(node, first = false) {
    if (!node || node.querySelector('.pa-theme')) return;
    const button = document.createElement('button');
    button.className = 'pa-theme';
    button.type = 'button';
    label(button);
    button.addEventListener('click', () => {
      dark = !dark;
      apply();
      try { localStorage.setItem(key, root.dataset.appearance); } catch {}
    });
    first ? node.prepend(button) : node.append(button);
  }
  apply();
  window.JATheme = { mount };
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      dark = event.newValue === 'dark';
      apply();
    }
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { dark = localStorage.getItem(key) === 'dark'; } catch {}
    apply();
  });
  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('topbar') || document.getElementById('ja-gate')) return;
    const wrap = document.querySelector('header .wrap');
    mount(wrap || document.querySelector('.hmain .right-actions, main>header nav, body>nav') || document.querySelector('.hmain, header'), !!wrap);
  });
})();
