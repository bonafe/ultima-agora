//Back in the call after a reload: the person's own, or the phone's browser discarding the tab while it was in the
//background. The app remembers, in THIS tab only (sessionStorage), that the person was in the call of a workspace and
//whether the microphone and camera were on, and puts them back.
//
//Only shortly after the page went away (REJOIN_WITHIN_MS): a tab reopened hours later does not join a call by itself.
//Leaving the call ("Sair", or switching workspace) forgets it.
const KEY = 'agora:call';
export const REJOIN_WITHIN_MS = 10 * 60 * 1000;

const sessionStore = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };

export class CallMemory {
    #storage;
    #now;
    #maxAgeMs;

    constructor({ storage = sessionStore(), now = () => Date.now(), maxAgeMs = REJOIN_WITHIN_MS } = {}) {
        this.#storage = storage;
        this.#now = now;
        this.#maxAgeMs = maxAgeMs;
    }

    #read() { try { return JSON.parse(this.#storage?.getItem(KEY) ?? 'null'); } catch { return null; } }
    #write(value) { try { if (value) this.#storage?.setItem(KEY, JSON.stringify(value)); else this.#storage?.removeItem(KEY); } catch { /* storage blocked: no rejoin */ } }

    //{ mic, cam } when this tab was in the call of `workspaceId` a short while ago, else null. Read it BEFORE watch():
    //the room is not joined yet when the page starts, and watching forgets a call the room is not in.
    //A call remembered for ANOTHER workspace is forgotten: opening a different workspace ends the call (R-SES-3).
    pending(workspaceId) {
        const last = this.#read();
        if (!last) return null;
        if (last.workspaceId !== workspaceId || !(this.#now() - last.at <= this.#maxAgeMs)) { this.#write(null); return null; }
        return { mic: !!last.mic, cam: !!last.cam };
    }

    //Follows the room: in the call = remembered (with the time, refreshed when the page is hidden or goes away), out = forgotten
    watch(room, workspaceId) {
        const save = () => {
            if (room.joined) {
                const me = room.participants.find(p => p.self);
                this.#write({ workspaceId, mic: !!me?.mic, cam: !!me?.cam, at: this.#now() });
            } else if (this.#read()?.workspaceId === workspaceId) this.#write(null);
        };
        const touch = () => { if (room.joined) save(); };
        const stop = room.on('change', save);
        addEventListener('pagehide', touch);
        document.addEventListener('visibilitychange', touch);
        return () => { stop?.(); removeEventListener('pagehide', touch); document.removeEventListener('visibilitychange', touch); };
    }
}

//After joining without a click, the browser may refuse to play the others' sound (autoplay). The first touch or key
//anywhere on the page counts as the gesture: play whatever video of the call is paused.
export function resumeMediaOnGesture(root = document) {
    const resume = () => {
        stop();
        for (const video of deepVideos(root)) if (video.paused && video.srcObject) video.play().catch(() => {});
    };
    const stop = () => { removeEventListener('pointerdown', resume, true); removeEventListener('keydown', resume, true); };
    addEventListener('pointerdown', resume, true);
    addEventListener('keydown', resume, true);
    return stop;
}

function* deepVideos(node) {
    for (const element of node.querySelectorAll('*')) {
        if (element.localName === 'video') yield element;
        if (element.shadowRoot) yield* deepVideos(element.shadowRoot);
    }
}
