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
  const phone = navigator.languages.find((language) => /^(el|en)\b/.test(language))
  document.documentElement.lang = isLanguage(saved) ? saved : (phone?.slice(0, 2) ?? 'en')
}
