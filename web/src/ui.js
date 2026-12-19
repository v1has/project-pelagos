// Safe DOM construction and data labels.
//
// Every string handed to el() becomes a text node: artifact metadata (model names,
// sources, run details, per-step tau) is untrusted and is never parsed as markup.
// The viewer does not use innerHTML anywhere.

export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") node.className = String(v);
      else if (k === "style") {
        for (const [sk, sv] of Object.entries(v)) node.style.setProperty(sk, String(sv));
      } else if (k.startsWith("on") || k === "href" || k === "src" || k === "srcdoc") {
        throw new Error(`el(): attribute ${k} is not allowed`);
      } else node.setAttribute(k, String(v));
    }
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Text in charts follows the page's text size (10 px beside the desktop's 11.5 px).
export function chartFont() {
  const px = Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.87);
  return { px, font: `${px}px ${getComputedStyle(document.body).fontFamily}` };
}

// Replace a container's contents.
export function setChildren(node, ...children) {
  node.replaceChildren();
  append(node, children);
}

// "analysis" (tau 0) or "forecast +6 h" (a model step after the analysis).
export function tauLabel(tau) {
  if (!Number.isFinite(tau)) return "step";
  return tau === 0 ? "analysis" : `forecast +${tau} h`;
}

// What the ocean field on screen is, at time weights (i0, i1, w) between source steps.
// A blend of two steps is labelled as a blend, never as one of them.
// Returns {text, warn}.
export function oceanStepLabel(tau, i0, i1, w, covers, heldAt) {
  if (!covers) return { text: `current held at ${heldAt}`, warn: true };
  if (!Array.isArray(tau)) return { text: i0 === i1 || w === 0 ? "current" : "current interpolated", warn: false };
  if (i0 === i1 || w === 0) return { text: `current ${tauLabel(tau[i0])}`, warn: false };
  const pct = Math.round(w * 100);
  return { text: `current interpolated ${tauLabel(tau[i0])} → ${tauLabel(tau[i1])} · ${pct}%`, warn: false };
}
