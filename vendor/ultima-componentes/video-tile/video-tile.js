//One person's picture in a call (video or avatar, name, state, live caption). The video element is kept between
//repaints so that it never flickers. Styles: video-tile.css (and audio-level/voice-ring.css for the ring).
//person: { self, mic, cam, speaking, transcribing, recording, clientId, stream, user: { id, name, color } }
import { h } from '../base/dom.js';
import { loadTexts } from '../base/texts.js';

const textsFor = await loadTexts(import.meta.url);

//openable: the picture is a button that sends "open-person" { userId, name, clientId } for the host to act on
export function createTile(person, { openable = true } = {}) {
    const video = h('video', { autoplay: true, playsinline: true, muted: person.self, 'aria-hidden': 'true' });
    video.muted = person.self;                   // never play my own voice back to me
    const avatar = h('div', { class: 'avatar' }, h('span'));
    const name = h('span', { class: 'name' });
    const off = h('span', { class: 'off' });
    const caption = h('div', { class: 'caption', 'aria-hidden': 'true' });
    const element = h('div', { class: 'tile', role: 'listitem' }, video, avatar, caption, h('div', { class: 'label' }, name, off));
    const open = openable ? h('button', { type: 'button', class: 'open' }) : null;
    if (open) {
        open.addEventListener('click', () => open.dispatchEvent(new CustomEvent('open-person', { bubbles: true, composed: true, detail: { userId: element.dataset.user, name: element.dataset.name, clientId: element.dataset.client } })));
        element.append(open);
    }
    return { element, video, avatar, name, off, caption, open };
}

//captions: anything with captionOf(userId) -> text or null
export function paintTile(tile, person, captions, texts = {}) {
    const t = textsFor(tile.element.isConnected ? tile.element : null, texts);
    const hasVideo = !!person.stream && person.cam;
    if (tile.video.srcObject !== person.stream) tile.video.srcObject = person.stream;
    if (person.stream) tile.video.play?.().catch(() => {});
    tile.element.classList.toggle('self', person.self);
    tile.element.classList.toggle('has-video', hasVideo);
    tile.element.classList.toggle('speaking', person.speaking && person.mic);
    tile.element.classList.toggle('connecting', !person.self && !person.stream);
    tile.element.dataset.user = person.user.id;
    tile.element.dataset.name = person.user.name;
    tile.element.dataset.client = String(person.clientId ?? '');
    if (tile.open) { tile.open.setAttribute('aria-label', t('open', { name: person.user.name })); tile.open.title = tile.open.getAttribute('aria-label'); }
    tile.avatar.style.background = person.user.color ?? '#667';
    tile.avatar.firstElementChild.textContent = [...(person.user.name ?? '?').replace(new RegExp(t('genericName')), '')][0]?.toUpperCase() ?? '?';
    tile.name.textContent = person.self ? t('you', { name: person.user.name }) : person.user.name;
    tile.off.textContent = [person.mic ? '' : '🔇', person.cam ? '' : '🚫', person.transcribing ? '📝' : '', person.recording ? '🔴' : ''].filter(Boolean).join(' ');
    tile.caption.textContent = captions?.captionOf(person.user.id) ?? '';
    const state = [t(person.mic ? 'micOn' : 'micOff'), t(person.cam ? 'camOn' : 'camOff'), person.speaking && person.mic ? t('speaking') : '',
        person.transcribing ? t('transcribed') : '', person.recording ? t('recording') : ''].filter(Boolean).join(', ');
    tile.element.setAttribute('aria-label', `${person.self ? t('you', { name: person.user.name }) : person.user.name}: ${state}`);
}
