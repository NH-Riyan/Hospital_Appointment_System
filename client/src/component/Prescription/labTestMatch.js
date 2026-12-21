const normalise = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const candidateKeys = (item) => {
  const keys = [normalise(item.code), normalise(item.name)];
  const name = String(item.name ?? "");
  const parenIdx = name.indexOf("(");
  if (parenIdx !== -1) {
    keys.push(normalise(name.slice(0, parenIdx)));
    for (const m of name.matchAll(/\(([^)]*)\)/g)) {
      keys.push(normalise(m[1]));
    }
  }
  return keys.filter(Boolean);
};

export const matchLabTests = (prescribedTests = [], catalog = []) => {
  const byKey = new Map();
  for (const item of catalog) {
    if (!item) continue;
    for (const key of candidateKeys(item)) {
      if (!byKey.has(key)) byKey.set(key, item);
    }
  }

  const matched = [];
  const unmatched = [];
  const seen = new Set();

  for (const raw of prescribedTests) {
    const key = normalise(raw);
    const hit = key ? byKey.get(key) : undefined;
    if (hit) {
      if (!seen.has(hit.code)) {
        seen.add(hit.code);
        matched.push(hit);
      }
    } else {
      unmatched.push(raw);
    }
  }

  return { matched, unmatched };
};
