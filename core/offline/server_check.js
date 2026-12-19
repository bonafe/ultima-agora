//Is the server of this page answering? The offline shell (sw.js) serves the app from its cache whenever the network
//fails, and that also hides failures that are not "no network": a server that is down, or a self-signed certificate
//that changed (the browser refuses the connection, and the warning page that would let the person accept the new one
//never shows, because the service worker answered instead).
//
//A HEAD request is never intercepted by sw.js (it only handles GET), so it really goes to the server.
//  'ok'           the server answered (any HTTP status)
//  'offline'      the device has no network: the offline shell is doing its job
//  'unreachable'  there is a network but the server did not answer (down, wrong address, or a certificate to accept again)
export async function checkServer({ url = location.href, fetch = globalThis.fetch, online = () => navigator.onLine } = {}) {
    try {
        await fetch(url, { method: 'HEAD', cache: 'no-store' });
        return 'ok';
    } catch {
        return online() ? 'unreachable' : 'offline';
    }
}

//The parameter that makes sw.js let a navigation go straight to the network (no cached copy as a fallback), so the
//browser shows its own error or certificate page. The app removes it from the address once it has loaded.
export const DIRECT_PARAM = 'direto';

export function directUrl(href = location.href) {
    const url = new URL(href);
    url.searchParams.set(DIRECT_PARAM, '1');
    return url.toString();
}

//Removes the parameter from the address bar (a reload or a shared link must not skip the offline shell)
export function dropDirectParam() {
    const url = new URL(location.href);
    if (!url.searchParams.has(DIRECT_PARAM)) return;
    url.searchParams.delete(DIRECT_PARAM);
    history.replaceState(history.state, '', url.toString());
}
