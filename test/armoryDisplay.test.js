const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanGameDisplayString } = require("../.server-dist/shared/armory");

test("cleanGameDisplayString strips named colors, hex colors, atlases and links", () => {
  assert.equal(cleanGameDisplayString("|cnIQ4:Ancient Hash'ey Battle Art|r"), "Ancient Hash'ey Battle Art");
  assert.equal(
    cleanGameDisplayString("Enchanted: |cff1eff00Mark of the Worldsoul|r |A:Professions-ChatIcon-Quality-Tier3:20:20|a"),
    "Enchanted: Mark of the Worldsoul"
  );
  assert.equal(cleanGameDisplayString("|Hitem:12345|h[Gem]|h|nline"), "[Gem] line");
  assert.equal(cleanGameDisplayString(null), "");
});
