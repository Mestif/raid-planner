const {
  normalizeBlizzardRealmSlug
} = require("../.server-dist/shared/blizzardIdentifiers.js");

function repairMissingPlayerRealms(layout) {
  const realmsByAccount = new Map();
  // WoW: Forever characters have no realm (name + surname); they never take one from the account.
  const isForever = (player) => player?.game === "forever";
  for (const player of layout?.players ?? []) {
    if (!player?.accountId || isForever(player)) continue;
    const realm = normalizeBlizzardRealmSlug(player.realm);
    if (!realm) continue;
    const realms = realmsByAccount.get(player.accountId) ?? new Set();
    realms.add(realm);
    realmsByAccount.set(player.accountId, realms);
  }

  let repaired = 0;
  for (const player of layout?.players ?? []) {
    if (isForever(player) || normalizeBlizzardRealmSlug(player.realm)) continue;
    const realms = realmsByAccount.get(player.accountId);
    if (!realms || realms.size !== 1) continue;
    player.realm = realms.values().next().value;
    repaired += 1;
  }
  return repaired;
}

module.exports = { repairMissingPlayerRealms };
