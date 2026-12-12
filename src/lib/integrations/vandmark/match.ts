/** Picks the ERP employee whose name best matches a DesignFlow designer's name. */

function tokens(name: string): string[] {
  return name
    .toUpperCase()
    .replace(/\([^)]*\)/g, " ") // drop "(FTM126)" style codes
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** 0 = no match; higher is better. */
export function nameMatchScore(designerName: string, erpName: string): number {
  const a = tokens(designerName);
  const b = tokens(erpName);
  if (a.length === 0 || b.length === 0) return 0;
  if (a.join(" ") === b.join(" ")) return 100;

  const common = new Set(["MUHAMMED", "MOHAMMED", "MUHAMMAD", "MUHAMAD","FATHIMA", "FATIMA"]);
  let score = 0;
  let distinctive = false;
  for (const t of a) {
    let points = 0;
    if (b.includes(t)) {
      // Long name parts count more than initials.
      points = t.length >= 3 ? 10 : 2;
    } else if (t.length >= 4 && b.some((u) => u.length >= 4 && editDistance(t, u) <= 1)) {
      points = 7; // e.g. FAVAS / FAVAZ
    } else if (t.length >= 3 && b.some((u) => u.length >= 3 && (u.startsWith(t) || t.startsWith(u)))) {
      points = 5;
    }
    score += points;
    if (points >= 5 && !common.has(t)) distinctive = true;
  }
  // Sharing only a very common name (e.g. "Muhammed") is weak evidence.
  return distinctive ? score : Math.min(score, 4);
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

export function bestNameMatch<T extends { name: string }>(
  designerName: string,
  candidates: T[]
): T | null {
  let best: T | null = null;
  let bestScore = 0;
  let tie = false;
  for (const c of candidates) {
    const s = nameMatchScore(designerName, c.name);
    if (s > bestScore) {
      best = c;
      bestScore = s;
      tie = false;
    } else if (s === bestScore && s > 0) {
      tie = true;
    }
  }
  // Ambiguous or weak matches are left for the manager to pick.
  return bestScore >= 5 && !tie ? best : null;
}
