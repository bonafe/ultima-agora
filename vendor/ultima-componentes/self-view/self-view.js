//What the others get from me, shown only to me and very small: my camera while it is on and bars that move with my
//microphone. The host places `element` and gives it a size. `room`: as in audio-level/audio-levels.js, plus `cam`.
import { h } from '../base/dom.js';
import { BARS } from '../spectrum-bars/spectrum.js';

export const SELF_VIEW_CSS = new URL('./self-view.css', import.meta.url).href;

export function createSelfView(room) {
    const video = h('video', { playsinline: true, autoplay: true, hidden: true });
    video.muted = true;
    const bars = h('span', { class: 'self-bars', hidden: true }, ...Array.from({ length: BARS }, () => h('i')));
    const element = h('span', { class: 'self-view', 'aria-hidden': 'true', hidden: true }, video, bars);     // the buttons already say mic/camera on or off
    return {
        element,
        paint() {
            const me = room.joined ? room.participants.find(p => p.self) : null;
            const stream = me?.cam ? me.stream : null;
            if (video.srcObject !== stream) video.srcObject = stream;
            if (stream) video.play?.()?.catch(() => {});
            video.hidden = !stream;
            bars.hidden = !me?.mic;
            element.hidden = !me || (!me.cam && !me.mic);
            element.classList.toggle('with-video', !!stream);
        },
        sound(values) { [...bars.children].forEach((bar, i) => bar.style.setProperty('--level', (values?.[i] ?? 0).toFixed(2))); },
        dispose() { video.srcObject = null; element.remove(); },
    };
}
