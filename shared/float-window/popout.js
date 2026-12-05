//Shows a live element in ANOTHER browser window (multi-monitor) or in a Picture-in-Picture window.
//
//The element is not copied or reloaded: it is moved into the new window's document. The code keeps running in the
//main window, so everything stays bound exactly as before; only the pixels
//are drawn elsewhere. The cost: the main window must stay open (closing it ends the pop-outs, which dock back
//when the page reloads) and an element that listens on the global `document` hears only the main window.
//
//theme: { copy: [names of CSS variables to copy to the new window], bg, surface, border, text, accent: name of the
//variable that holds each colour }, read from `themeSource`.
import { h } from '../base/dom.js';
import { loadTexts } from '../base/texts.js';

const textsFor = await loadTexts(import.meta.url);
const COLOURS = { bg: 'Canvas', surface: 'Canvas', border: 'GrayText', text: 'CanvasText', accent: 'Highlight' };

//Returns { window, body, close() } or null when the browser refused the window (pop-up blocker).
//themeSource: element whose computed variables the new window copies. onClosed: the person closed/reloaded it.
export function openPopout({ title, rect, themeSource, onDock, onClosed, onHide = null, dockLabel = null, theme = {}, texts = {}, open = (...args) => window.open(...args) }) {
    const features = ['popup=yes', `width=${Math.round(rect.w)}`, `height=${Math.round(rect.h)}`, `left=${Math.round(rect.x)}`, `top=${Math.round(rect.y)}`].join(',');
    const win = open('', '', features);
    if (!win) return null;

    const doc = win.document;
    doc.open();
    doc.write(`<!doctype html><html lang="${document.documentElement.lang || 'pt-BR'}"><head><meta charset="utf-8"><base href="${document.baseURI}"></head><body></body></html>`);
    doc.close();
    return furnish(win, { title, themeSource, onDock, onClosed, onHide, dockLabel, theme, texts });
}

//Document Picture-in-Picture (Chrome/Edge): a small always-on-top window, like Google Meet's when you switch tabs.
//Same idea as the pop-out (the live element is moved in; the code keeps running here) but the browser owns the window:
//no position, no address bar, ONE at a time, and opening needs a user gesture (or the browser's own trigger, such as
//the Media Session `enterpictureinpicture` action). Returns null when unsupported or refused.
export const pipSupported = (target = window) => 'documentPictureInPicture' in target;

export async function openPip({ title, rect, themeSource, onDock, onClosed, onHide = null, dockLabel = null, theme = {}, texts = {}, request = options => window.documentPictureInPicture.requestWindow(options) }) {
    let win;
    try { win = await request({ width: Math.round(rect.w), height: Math.round(rect.h) }); } catch { return null; }
    if (!win) return null;
    win.document.title = title;
    return furnish(win, { title, themeSource, onDock, onClosed, onHide, dockLabel, theme, texts });
}

//Dresses an empty window: theme, a bar with the way back, a body for the component; watches it closing.
function furnish(win, { title, themeSource, onDock, onClosed, onHide, dockLabel, theme, texts }) {
    const t = textsFor(themeSource, texts);
    dockLabel ??= t('dock');
    const doc = win.document;
    doc.title = title;

    const computed = getComputedStyle(themeSource);
    const style = doc.createElement('style');
    style.textContent = `
        html, body { height: 100%; margin: 0; }
        body { display: flex; flex-direction: column; background: var(--popout-surface); color: var(--popout-text); font: 14px/1.4 system-ui, sans-serif; }
        .popout-bar { display: flex; align-items: center; gap: .5rem; padding: .25rem .6rem; background: var(--popout-bg); border-bottom: 1px solid var(--popout-border); }
        .popout-bar strong { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .popout-bar button { font: inherit; padding: .15rem .6rem; border: 1px solid var(--popout-border); border-radius: .3rem; background: var(--popout-surface); color: inherit; cursor: pointer; }
        .popout-bar button:focus-visible { outline: 2px solid var(--popout-accent); outline-offset: 1px; }
        .popout-body { flex: 1; min-height: 0; overflow: auto; position: relative; }
        .popout-body > * { box-sizing: border-box; min-height: 100%; }`;
    doc.head.append(style);
    for (const name of theme.copy ?? []) doc.documentElement.style.setProperty(name, computed.getPropertyValue(name));
    for (const [role, fallback] of Object.entries(COLOURS)) doc.documentElement.style.setProperty(`--popout-${role}`, (theme[role] && computed.getPropertyValue(theme[role]).trim()) || fallback);

    const heading = h('strong', {}, title);
    const body = h('div', { class: 'popout-body' });
    doc.body.append(h('div', { class: 'popout-bar' }, heading, h('button', { type: 'button', onClick: () => onDock() }, dockLabel), onHide ? h('button', { type: 'button', onClick: () => onHide() }, t('hide')) : null), body);

    let closed = false;
    const finish = () => { if (closed) return; closed = true; clearInterval(poll); removeEventListener('pagehide', closeWithMain); onClosed(); };
    const closeWithMain = () => { try { win.close(); } catch { /* already gone */ } };
    win.addEventListener('pagehide', finish);
    const poll = setInterval(() => { if (win.closed) finish(); }, 500);       //pagehide is not always delivered when the window is closed
    addEventListener('pagehide', closeWithMain);

    return {
        window: win, body,
        setTitle(text) { doc.title = text; heading.textContent = text; },
        focus() { win.focus(); },
        close() { if (closed) return; closed = true; clearInterval(poll); removeEventListener('pagehide', closeWithMain); closeWithMain(); },
    };
}
