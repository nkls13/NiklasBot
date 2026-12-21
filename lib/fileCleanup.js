// Deletes a file if it exists, logging the outcome through the caller's
// logger. Used throughout index.js for audio/TTS cleanup (PCM/WAV scratch
// files, orphaned recordings, TTS output) — a missing or already-removed
// file is not an error, it's the common case.

const fs = require("fs");

function safeDeleteFile(filePath, description, logger) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      logger.info(`🗑️ Cleaned up ${description}: ${filePath}`);
      return true;
    }
    return false;
  } catch (error) {
    logger.error(`❌ Failed to delete ${description}:`, error);
    return false;
  }
}

module.exports = { safeDeleteFile };
