// a4ashiqur cloud client — talks to Supabase over plain fetch (no SDK).
// Uses PostgREST for the single encrypted vault row and the Storage API
// for encrypted file blobs. Every value sent is already ciphertext; the
// anon key is public by design and only authorises access to ciphertext.
//
// Table: public.oxomic_vault (id text PK, salt text, ciphertext text, updated_at)
//   One row, id = "vault". See supabase.sql for the schema + RLS policies.
// Bucket: vault-files (private). Objects are stored under random ids
//   (files/<uid>) — never under the original filename, so even object
//   names leak nothing. The original filename lives inside the encrypted
//   vault JSON only.
(function (root) {
  const ROW_ID = "vault";
  const BUCKET = "vault-files";

  function base(url) { return String(url).replace(/\/+$/, ""); }

  function headers(anonKey, extra) {
    return Object.assign({
      apikey: anonKey,
      Authorization: "Bearer " + anonKey,
    }, extra || {});
  }

  async function rest(url, anonKey, path, opts) {
    const res = await fetch(base(url) + path, Object.assign({}, opts, {
      headers: headers(anonKey, (opts && opts.headers) || {}),
    }));
    return res;
  }

  // Fetch the vault row. Returns null when no row exists yet (fresh vault).
  async function fetchVaultRow(url, anonKey) {
    const res = await rest(url, anonKey, "/rest/v1/oxomic_vault?id=eq." + ROW_ID + "&select=salt,ciphertext", {});
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error("Cloud read failed (HTTP " + res.status + "): " + t.slice(0, 200));
    }
    const rows = await res.json();
    if (!rows || !rows.length) return null;
    return { salt: rows[0].salt, ciphertext: rows[0].ciphertext };
  }

  // Insert-or-update the vault row (upsert on id).
  async function saveVaultRow(url, anonKey, saltB64, envelopeStr) {
    const res = await rest(url, anonKey, "/rest/v1/oxomic_vault", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ id: ROW_ID, salt: saltB64, ciphertext: envelopeStr, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error("Cloud save failed (HTTP " + res.status + "): " + t.slice(0, 200));
    }
  }

  // Upload one encrypted file blob. Returns the storage path.
  async function uploadFile(url, anonKey, storagePath, bytes, mime) {
    const res = await rest(url, anonKey,
      "/storage/v1/object/" + BUCKET + "/" + encodeURIComponent(storagePath).replace(/%2F/g, "/"),
      {
        method: "POST",
        headers: { "Content-Type": mime || "application/octet-stream", "x-upsert": "true" },
        body: bytes,
      });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error("Cloud file upload failed (HTTP " + res.status + "): " + t.slice(0, 200));
    }
    return storagePath;
  }

  // Download one encrypted file blob as raw bytes (ArrayBuffer).
  async function downloadFile(url, anonKey, storagePath) {
    const res = await rest(url, anonKey,
      "/storage/v1/object/" + BUCKET + "/" + encodeURIComponent(storagePath).replace(/%2F/g, "/"),
      {});
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error("Cloud file download failed (HTTP " + res.status + "): " + t.slice(0, 200));
    }
    return res.arrayBuffer();
  }

  // Delete one encrypted file blob. Missing files are not an error.
  async function deleteFile(url, anonKey, storagePath) {
    const res = await rest(url, anonKey,
      "/storage/v1/object/" + BUCKET + "/" + encodeURIComponent(storagePath).replace(/%2F/g, "/"),
      { method: "DELETE" });
    if (!res.ok && res.status !== 404) {
      const t = await res.text().catch(() => "");
      throw new Error("Cloud file delete failed (HTTP " + res.status + "): " + t.slice(0, 200));
    }
  }

  // Quick connectivity check used by the smoke test / setup page:
  // true when the Supabase project answers at all.
  async function ping(url, anonKey) {
    try {
      const res = await rest(url, anonKey, "/rest/v1/oxomic_vault?select=id&limit=1", {});
      return res.ok;
    } catch { return false; }
  }

  const api = { fetchVaultRow, saveVaultRow, uploadFile, downloadFile, deleteFile, ping, ROW_ID, BUCKET };
  if (root) root.A4Cloud = api;
})(typeof window !== "undefined" ? window : globalThis);
