// Pure formatting for the Fortnite cosmetics listing — no network/Discord
// dependency, so it's unit testable on its own. Fetching the API data stays
// in index.js; this just turns the resulting JSON (or its absence) into the
// message text that gets posted.

const BR_RARITY_PRICES = {
  Common: "500 V-Bucks",
  Uncommon: "800 V-Bucks",
  Rare: "1,200 V-Bucks",
  Epic: "1,500 V-Bucks",
  Legendary: "2,000 V-Bucks",
  Mythic: "2,500 V-Bucks",
};

const VEHICLE_RARITY_PRICES = {
  Common: "200 V-Bucks",
  Uncommon: "400 V-Bucks",
  Rare: "600 V-Bucks",
  Epic: "800 V-Bucks",
  Legendary: "1,000 V-Bucks",
};

function priceInfoFor(item, rarityPrices) {
  if (item.price) return ` • ${item.price} V-Bucks`;
  if (item.finalPrice) return ` • ${item.finalPrice} V-Bucks`;
  if (item.regularPrice) return ` • ${item.regularPrice} V-Bucks`;
  const rarity = item.rarity?.displayValue || "Unknown";
  return ` • ~${rarityPrices[rarity] || "Unknown Price"}`;
}

// `logger` is optional and only used to note malformed individual items
// without aborting the whole listing — defaults to a no-op so callers that
// don't care about that (e.g. tests) don't need to pass one.
function formatShopMessage(data, logger = { info: () => {} }) {
  if (!data || !data.data || !data.data.items) {
    throw new Error("No cosmetics data available");
  }

  let shopMessage = `**Latest Fortnite Cosmetics**\n`;
  shopMessage += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

  const brItems = data.data.items.br || [];
  const legoItems = data.data.items.lego || [];
  const carItems = data.data.items.cars || [];

  if (brItems.length > 0) {
    shopMessage += `**🎮 Battle Royale Items:**\n`;
    brItems.slice(0, 8).forEach((item) => {
      try {
        const name = item.name || "Unknown Item";
        const type = item.type?.displayValue || "Cosmetic";
        const rarity = item.rarity?.displayValue || "Unknown";
        const set = item.set?.value || "";
        const description = item.description || "";
        const priceInfo = priceInfoFor(item, BR_RARITY_PRICES);

        shopMessage += `[${rarity.toUpperCase()}] **${name}**${priceInfo}\n`;
        shopMessage += `   ${type}${set ? ` • ${set}` : ""}\n`;
        if (description) shopMessage += `   *${description}*\n`;
        shopMessage += `\n`;
      } catch (itemError) {
        logger.info("Error processing BR item:", itemError);
      }
    });
  }

  if (legoItems.length > 0) {
    shopMessage += `**LEGO Items:**\n`;
    legoItems.slice(0, 4).forEach((item) => {
      try {
        const cosmeticId = item.cosmeticId || "Unknown";
        const name = cosmeticId.replace("Character_", "").replace(/_/g, " ");
        shopMessage += `• **${name}** • Free (LEGO Fortnite)\n`;
      } catch (itemError) {
        logger.info("Error processing LEGO item:", itemError);
      }
    });
    shopMessage += `\n`;
  }

  if (carItems.length > 0) {
    shopMessage += `**Vehicle Items:**\n`;
    carItems.slice(0, 4).forEach((item) => {
      try {
        const name = item.name || "Unknown Vehicle";
        const rarity = item.rarity?.displayValue || "Unknown";
        const priceInfo = priceInfoFor(item, VEHICLE_RARITY_PRICES);

        shopMessage += `[${rarity.toUpperCase()}] **${name}**${priceInfo}\n`;
      } catch (itemError) {
        logger.info("Error processing car item:", itemError);
      }
    });
    shopMessage += `\n`;
  }

  if (data.data.build) {
    shopMessage += `**Build:** ${data.data.build.replace(/\\u002B/g, "+")}\n`;
  }
  if (data.data.lastAdditions) {
    shopMessage += `**Last Updated:** ${new Date(data.data.lastAdditions.br).toLocaleString()}\n`;
  }

  shopMessage += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  shopMessage += `Use \`/fortnite\` to check again!`;

  return shopMessage;
}

function formatFallbackMessage() {
  return (
    `**Fortnite Cosmetics**\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `Fallback data available — cosmetics update regularly.\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
  );
}

function formatUnavailableMessage() {
  return (
    `**Fortnite Cosmetics**\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `**Unable to fetch cosmetics data**\n\n` +
    `**Possible reasons:**\n` +
    `• Fortnite API requires authentication\n` +
    `• API is temporarily down\n` +
    `• Network connection issues\n\n` +
    `**To fix:** Add \`FORTNITE_API_KEY=your_key\` to your .env file\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
  );
}

module.exports = { formatShopMessage, formatFallbackMessage, formatUnavailableMessage };
