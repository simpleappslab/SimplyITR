/* ============================================================
   vault.js — password-protected backups, made on the device.
   PBKDF2-SHA-256 (310,000 rounds) turns the password into an
   AES-256-GCM key; GCM also detects a wrong password or a changed
   file. Uses the browser's own Web Crypto; nothing is sent anywhere.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Vault = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

var FORMAT = 'simplyitr-backup', ITER = 310000;
function subtle(){
  var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || (typeof self !== 'undefined' && self.crypto);
  if (!c || !c.subtle) throw new Error('This browser cannot encrypt. Use a current browser over HTTPS.');
  return c;
}
function b64(bytes){
  var s = ''; bytes = new Uint8Array(bytes);
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str){
  var s = atob(str), b = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
async function keyFrom(password, salt, iterations){
  var c = subtle();
  var base = await c.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  return c.subtle.deriveKey({ name:'PBKDF2', hash:'SHA-256', salt: salt, iterations: iterations },
                            base, { name:'AES-GCM', length:256 }, false, ['encrypt', 'decrypt']);
}

/* payload: any JSON-able object. Returns the backup file's text. */
async function seal(payload, password, opts){
  if (!password || String(password).length < 8) throw new Error('Use a password of at least 8 characters.');
  var c = subtle(), it = (opts && opts.iterations) || ITER;
  var salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
  var key = await keyFrom(password, salt, it);
  var ct = await c.subtle.encrypt({ name:'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return JSON.stringify({ format: FORMAT, version: 1, created: new Date().toISOString().slice(0, 10),
    kdf: { name:'PBKDF2', hash:'SHA-256', iterations: it, salt: b64(salt) },
    cipher: { name:'AES-GCM', iv: b64(iv) }, data: b64(ct) });
}

function isBackup(obj){ return !!obj && typeof obj === 'object' && obj.format === FORMAT && !!obj.data; }

async function open(fileText, password){
  var o = typeof fileText === 'string' ? JSON.parse(fileText) : fileText;
  if (!isBackup(o)) throw new Error('This is not a SimplyITR backup.');
  var key = await keyFrom(password, unb64(o.kdf.salt), o.kdf.iterations);
  var pt;
  try { pt = await subtle().subtle.decrypt({ name:'AES-GCM', iv: unb64(o.cipher.iv) }, key, unb64(o.data)); }
  catch (e){ var err = new Error('Wrong password, or the file has been changed.'); err.code = 'BAD_PASSWORD'; throw err; }
  return JSON.parse(new TextDecoder().decode(pt));
}

return { seal: seal, open: open, isBackup: isBackup, FORMAT: FORMAT };
});
