/* Toasts + modal dialogs. Framework-free. */
import { el } from '../util/dom.js';

const ICONS = { ok: '✓', warn: '!', err: '✕', info: 'ℹ' };

export function toast(message, type = 'info', ms = 2600) {
  const host = document.getElementById('toastHost');
  if (!host) return;
  const node = el('div.toast', { class: 'toast toast--' + type, role: 'status' }, [
    el('span', { class: 'toast-ic' }, ICONS[type] || ''),
    el('span', {}, message),
  ]);
  host.appendChild(node);
  const kill = () => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 320);
  };
  const t = setTimeout(kill, ms);
  node.addEventListener('click', () => { clearTimeout(t); kill(); });
  return kill;
}

/**
 * Show a modal. `render(close)` returns the modal body content.
 * Returns a close() function.
 */
export function modal(render, { dismissable = true } = {}) {
  const host = document.getElementById('modalHost');
  const close = () => {
    scrim.classList.add('out');
    setTimeout(() => { scrim.remove(); document.removeEventListener('keydown', onKey); }, 180);
  };
  const onKey = (e) => { if (dismissable && e.key === 'Escape') close(); };

  const body = render(close);
  const dialog = el('div.modal', { role: 'dialog', 'aria-modal': 'true' }, body);
  const scrim = el('div.modal-scrim', {
    onclick: (e) => { if (dismissable && e.target === scrim) close(); },
  }, dialog);

  host.appendChild(scrim);
  document.addEventListener('keydown', onKey);
  // focus first focusable
  setTimeout(() => {
    const f = dialog.querySelector('input, button, select, [tabindex]');
    f && f.focus();
  }, 40);
  return close;
}

/** Convenience confirm dialog. Resolves true/false. */
export function confirmModal({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    modal((close) => [
      el('h2', {}, title),
      message ? el('p.modal-sub', {}, message) : null,
      el('div.modal-actions', {}, [
        el('button.btn.btn--ghost', { onclick: () => { close(); resolve(false); } }, 'Cancel'),
        el('button', {
          class: 'btn ' + (danger ? 'btn--danger' : 'btn--primary'),
          onclick: () => { close(); resolve(true); },
        }, confirmText),
      ]),
    ]);
  });
}
