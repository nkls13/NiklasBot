// Pure "which files are old enough to delete" logic for the periodic
// orphaned-audio-file cleanup (Oracle VM safety — recordings/TTS output that
// somehow didn't get removed after use). index.js owns the actual fs reads
// (readdirSync/statSync) and deletes; this just decides, given each file's
// mtime, which names are expired.

// entries: [{ name, mtimeMs }]. A file exactly at maxAgeMs is not yet expired
// (matches the pre-extraction `>` check) — only strictly older files are.
function selectExpiredFiles(entries, maxAgeMs, now) {
  return entries
    .filter((entry) => now - entry.mtimeMs > maxAgeMs)
    .map((entry) => entry.name);
}

module.exports = { selectExpiredFiles };
