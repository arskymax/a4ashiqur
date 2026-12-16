// a4ashiqur crypto helpers — client-side encryption for private data.
//
// SECURITY MODEL:
// - No unlock key is shipped in this code or the built site. The key
//   exists only in the owner's memory and, briefly, in browser memory
//   after entry. Unlock is validated by decrypting existing data.
// - Everything uploaded is encrypted BEFORE it leaves the browser:
//   AES-256-GCM, key derived via PBKDF2-SHA256 (210,000 iterations).
//   The cloud only ever sees ciphertext, a random salt and random IVs.
// - The Supabase publishable/anon key is public by design (it ships in
//   the built JS). Anyone who finds it can read ciphertext rows, but
//   cannot decrypt them without the unlock key.
// - Envelope format {v:1,salt,iv,ct} is unchanged from the first cloud
//   build, so existing encrypted data still opens with the same key.
//
// Works in the browser (window.crypto.subtle) and in Node (webcrypto).
(function (root) {
  function getCrypto() {
    if (typeof crypto !== "undefined" && crypto.subtle && crypto.getRandomValues) return crypto;
    return null;
  }

  // Base64 / UTF-8 helpers. Prefer the platform built-ins (btoa/atob,
  // TextEncoder/TextDecoder — present in browsers and Node), with pure-JS
  // fallbacks so the code also runs in environments that lack them
  // (e.g. jsdom's script context has no TextEncoder global).
  const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64encodeManual(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64_ALPHABET[b0 >> 2] + B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)]
        + (i + 1 < bytes.length ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : "=")
        + (i + 2 < bytes.length ? B64_ALPHABET[b2 & 63] : "=");
    }
    return out;
  }
  function b64decodeManual(str) {
    const clean = String(str).replace(/[^A-Za-z0-9+/=]/g, "");
    const bytes = [];
    for (let i = 0; i < clean.length; i += 4) {
      const c0 = B64_ALPHABET.indexOf(clean[i]), c1 = B64_ALPHABET.indexOf(clean[i + 1]);
      const c2 = clean[i + 2] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 2]);
      const c3 = clean[i + 3] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 3]);
      bytes.push((c0 << 2) | (c1 >> 4));
      if (clean[i + 2] !== "=") bytes.push(((c1 & 15) << 4) | (c2 >> 2));
      if (clean[i + 3] !== "=") bytes.push(((c2 & 3) << 6) | c3);
    }
    return new Uint8Array(bytes);
  }
  function b64encode(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (typeof btoa !== "undefined") {
      let s = "";
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return btoa(s);
    }
    return b64encodeManual(bytes);
  }
  function b64decode(str) {
    if (typeof atob !== "undefined") {
      const bin = atob(str);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    return b64decodeManual(str);
  }
  function utf8encode(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    const utf8 = unescape(encodeURIComponent(str));
    const bytes = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
    return bytes;
  }
  function utf8decode(buf) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(buf);
    let s = "";
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return decodeURIComponent(escape(s));
  }

  function randomBytes(n) {
    const c = getCrypto();
    if (!c) throw new Error("WebCrypto is not available in this environment");
    const b = new Uint8Array(n);
    c.getRandomValues(b);
    return b;
  }

  // Derive a 256-bit AES-GCM key from the vault key + a salt.
  async function deriveKey(password, saltBytes) {
    const c = getCrypto();
    if (!c) throw new Error("WebCrypto is not available in this environment");
    const base = await c.subtle.importKey("raw", utf8encode(password), "PBKDF2", false, ["deriveKey"]);
    return c.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: 210000, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptBytes(key, dataBytes) {
    const c = getCrypto();
    const iv = randomBytes(12);
    const ct = await c.subtle.encrypt({ name: "AES-GCM", iv }, key, dataBytes);
    return { iv: b64encode(iv), ct: b64encode(ct) };
  }
  async function decryptBytes(key, ivB64, ctB64) {
    const c = getCrypto();
    const pt = await c.subtle.decrypt(
      { name: "AES-GCM", iv: b64decode(ivB64) },
      key,
      b64decode(ctB64)
    );
    return new Uint8Array(pt);
  }

  // Encrypt a JSON-able value into a portable envelope string:
  // {"v":1,"salt":"...","iv":"...","ct":"..."} — salt is random per vault.
  async function encryptJson(password, saltB64, value) {
    const salt = saltB64 ? b64decode(saltB64) : randomBytes(16);
    const key = await deriveKey(password, salt);
    const { iv, ct } = await encryptBytes(key, utf8encode(JSON.stringify(value)));
    return JSON.stringify({ v: 1, salt: b64encode(salt), iv, ct });
  }
  // Decrypt an envelope string. Returns { value, saltB64 }.
  // Throws if the password is wrong or the data is corrupt.
  async function decryptJson(password, envelopeStr) {
    const env = JSON.parse(envelopeStr);
    if (!env || env.v !== 1 || !env.salt || !env.iv || !env.ct) {
      throw new Error("Unrecognised vault data");
    }
    const salt = b64decode(env.salt);
    const key = await deriveKey(password, salt);
    const pt = await decryptBytes(key, env.iv, env.ct);
    return { value: JSON.parse(utf8decode(pt)), saltB64: env.salt };
  }

  // Encrypt one file's bytes with a given derived key (IV is random per file).
  async function encryptFileBytes(key, dataBytes) {
    return encryptBytes(key, dataBytes);
  }
  async function decryptFileBytes(key, ivB64, ctB64) {
    return decryptBytes(key, ivB64, ctB64);
  }

  const api = {
    b64encode, b64decode, randomBytes, deriveKey, utf8encode, utf8decode,
    encryptBytes, decryptBytes, encryptJson, decryptJson,
    encryptFileBytes, decryptFileBytes,
  };
  if (root) root.A4Crypto = api;
})(typeof window !== "undefined" ? window : globalThis);
