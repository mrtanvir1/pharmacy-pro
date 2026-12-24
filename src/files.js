// Save any file to the phone (Documents/PharmacyPro) or download it in the browser.
const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

export const textToBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** @returns where it was saved (text) */
export async function saveTextFile(name, text, mime = 'text/plain') {
  if (!isNative()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return name;
  }
  const { registerPlugin } = await import('@capacitor/core');
  const r = await registerPlugin('FileSaver').save({ name, data: textToBase64(text), mime, folder: 'Documents' });
  return r.path;
}
