const test = require("node:test");
const assert = require("node:assert/strict");
const { formatShopMessage, formatFallbackMessage, formatUnavailableMessage } = require("../lib/fortniteShop");

test("formatShopMessage throws when the response has no items payload", () => {
  assert.throws(() => formatShopMessage({}), /No cosmetics data available/);
  assert.throws(() => formatShopMessage({ data: {} }), /No cosmetics data available/);
});

test("formatShopMessage lists BR items with their rarity and explicit price", () => {
  const message = formatShopMessage({
    data: {
      items: {
        br: [
          {
            name: "Test Skin",
            type: { displayValue: "Outfit" },
            rarity: { displayValue: "Epic" },
            set: { value: "Test Set" },
            description: "A test description",
            price: 1500,
          },
        ],
      },
    },
  });

  assert.match(message, /\[EPIC\] \*\*Test Skin\*\* • 1500 V-Bucks/);
  assert.match(message, /Outfit • Test Set/);
  assert.match(message, /\*A test description\*/);
});

test("formatShopMessage falls back to the rarity price table when no price field is present", () => {
  const message = formatShopMessage({
    data: {
      items: {
        br: [{ name: "No Price Skin", rarity: { displayValue: "Legendary" } }],
      },
    },
  });

  assert.match(message, /No Price Skin.*• ~2,000 V-Bucks/);
});

test("formatShopMessage formats LEGO item names from their cosmeticId", () => {
  const message = formatShopMessage({
    data: {
      items: { lego: [{ cosmeticId: "Character_Foo_Bar" }] },
    },
  });

  assert.match(message, /\*\*Foo Bar\*\* • Free \(LEGO Fortnite\)/);
});

test("formatShopMessage formats vehicle items using the vehicle price table", () => {
  const message = formatShopMessage({
    data: {
      items: { cars: [{ name: "Test Car", rarity: { displayValue: "Rare" } }] },
    },
  });

  assert.match(message, /\[RARE\] \*\*Test Car\*\* • ~600 V-Bucks/);
});

test("formatShopMessage omits sections for item types that aren't present", () => {
  const message = formatShopMessage({ data: { items: { br: [] } } });

  assert.doesNotMatch(message, /Battle Royale Items/);
  assert.doesNotMatch(message, /LEGO Items/);
  assert.doesNotMatch(message, /Vehicle Items/);
});

test("formatShopMessage includes build and last-updated lines when present", () => {
  const message = formatShopMessage({
    data: {
      items: { br: [] },
      build: "30.00\\u002B",
      lastAdditions: { br: "2026-01-01T00:00:00.000Z" },
    },
  });

  assert.match(message, /\*\*Build:\*\* 30\.00\+/);
  assert.match(message, /\*\*Last Updated:\*\*/);
});

test("formatShopMessage keeps going when one item is malformed, logging via the injected logger", () => {
  const notes = [];
  const message = formatShopMessage(
    {
      data: {
        items: {
          br: [
            { get rarity() { throw new Error("boom"); } },
            { name: "Fine Skin", rarity: { displayValue: "Common" } },
          ],
        },
      },
    },
    { info: (...args) => notes.push(args) }
  );

  assert.equal(notes.length, 1);
  assert.match(message, /Fine Skin/);
});

test("formatFallbackMessage and formatUnavailableMessage return fixed, non-empty messages", () => {
  assert.match(formatFallbackMessage(), /Fallback data available/);
  assert.match(formatUnavailableMessage(), /Unable to fetch cosmetics data/);
});
