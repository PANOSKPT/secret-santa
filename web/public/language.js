// Logging in needs the secure address. Cloudflare can only redirect the whole domain, which has other things on it.
if (location.protocol === 'http:' && location.hostname !== 'localhost') location.protocol = 'https:'

// Loaded before the page is drawn, so nobody sees a flash of the wrong language. Vite copies this file as it is.
const isLanguage = (language) => language === 'en' || language === 'el'
function setLanguage(language) {
  if (!isLanguage(language)) return
  document.documentElement.lang = language
  try {
    localStorage.language = language
  } catch {
    // This browser blocks storage. The choice lasts until the page closes.
  }
}
{
  let saved
  try {
    saved = localStorage.language
  } catch {
    // The same.
  }
  // A Greek share link opens in Greek, unless this person already picked a language here.
  const linked = location.pathname.startsWith('/el/') ? 'el' : undefined
  const phone = navigator.languages.find((language) => /^(el|en)\b/.test(language))
  document.documentElement.lang = isLanguage(saved) ? saved : (linked ?? phone?.slice(0, 2) ?? 'en')
}
