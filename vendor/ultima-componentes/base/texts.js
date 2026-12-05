// Texts of the modules that are not elements: i18n/{pt-BR,en}.json next to the module, chosen by the `lang`
// of the nearest ancestor. Load once at module level; read synchronously; the caller may override any key.
import { DEFAULT_LOCALE, localeFor, fill } from './component.js';

export async function loadTexts(metaUrl) {
    const entries = await Promise.all([DEFAULT_LOCALE, 'en'].map(async locale => [locale, await (await fetch(new URL(`./i18n/${locale}.json`, metaUrl))).json()]));
    const dictionaries = Object.fromEntries(entries);
    return (element, overrides = {}) => {
        const dictionary = { ...dictionaries[element ? localeFor(element) : DEFAULT_LOCALE], ...overrides };
        return (key, params) => fill(dictionary[key] ?? key, params);
    };
}
