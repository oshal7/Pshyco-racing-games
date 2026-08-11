/* Tiny DOM helpers — no framework. */

/**
 * Create an element.
 * el('div.card#id', { onclick }, [children])  OR  el('button', {class:'btn'}, 'text')
 */
export function el(tag, props = {}, children = null) {
  // Support "div.class1.class2#id" shorthand
  let tagName = 'div';
  const m = String(tag).match(/^([a-zA-Z0-9]+)?([.#][^\s]*)?$/);
  if (m) {
    tagName = m[1] || 'div';
    const rest = m[2] || '';
    const classes = [];
    let id = null;
    rest.replace(/([.#])([^.#]+)/g, (_, sym, name) => {
      if (sym === '.') classes.push(name);
      else id = name;
      return '';
    });
    var node = document.createElement(tagName);
    if (classes.length) node.className = classes.join(' ');
    if (id) node.id = id;
  } else {
    node = document.createElement(tagName);
  }

  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = node.className ? node.className + ' ' + v : v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k in node && k !== 'list') {
      try { node[k] = v; } catch { node.setAttribute(k, v); }
    } else {
      node.setAttribute(k, v);
    }
  }

  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  if (children == null) return;
  if (Array.isArray(children)) {
    children.forEach((c) => appendChildren(node, c));
  } else if (children instanceof Node) {
    node.appendChild(children);
  } else {
    node.appendChild(document.createTextNode(String(children)));
  }
}

export function mount(parent, ...nodes) {
  parent.innerHTML = '';
  nodes.flat().forEach((n) => n && parent.appendChild(n instanceof Node ? n : document.createTextNode(String(n))));
  return parent;
}

export function clear(node) { if (node) node.innerHTML = ''; return node; }

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Frame-accurate delay using rAF-friendly timeout. */
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run fn on next animation frame. */
export const raf = (fn) => requestAnimationFrame(fn);
