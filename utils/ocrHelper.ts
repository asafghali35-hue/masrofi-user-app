export function analyzeBanknotes(up: string, combined: string[]) {
  const isLbp = /BANQUE DU LIBAN|LIVRES|100,000|50,000|20,000|10,000|5,000|1,000|100000|50000|20000|10000|5000|1000|ليرة|مصرف لبنان/.test(up);
  const isEur = /EURO|EYPO|BCE|ECB|EZB|EKT|EKP|€/.test(up);
  const isUsd = /UNITED STATES|FEDERAL RESERVE|DOLLAR|ONE HUNDRED|FIFTY DOLLARS|TWENTY DOLLARS|TEN DOLLARS|FIVE DOLLARS|TWO DOLLARS|ONE DOLLAR|\$/.test(up);
  const curr = isLbp ? "LBP" : isEur ? "EUR" : isUsd ? "USD" : "";

  const seenD: Record<string, boolean> = {};
  const dedup: string[] = [];
  for (let i = 0; i < combined.length; i++) {
    const sn = String(combined[i] || "");
    const dg = sn.replace(/\D/g, "");
    if (dg.length >= 7) {
      if (seenD[dg]) continue;
      seenD[dg] = true;
    }
    dedup.push(sn);
  }

  let singleDenom = 0;
  let estTotal = 0;

  if (curr === "LBP") {
    const lbpList = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    const lArr: number[] = [];
    for (let j = 0; j < lbpList.length; j++) {
      const val = lbpList[j];
      const formatted = val.toLocaleString("en-US");
      const rx = new RegExp("(?:" + formatted.replace(",", ",?") + ")", "g");
      const matches = up.match(rx);
      if (matches && matches.length > 0) {
        const qty = dedup.length <= 1 ? 1 : Math.max(1, Math.round(matches.length / 2));
        for (let k = 0; k < qty; k++) lArr.push(val);
      }
    }
    singleDenom = lArr[0] || 0;
    estTotal = lArr.length === dedup.length && dedup.length > 0
      ? lArr.reduce((a, b) => a + b, 0)
      : (lArr[0] || 0) * Math.max(1, dedup.length);
  } else if (curr === "EUR" || curr === "USD") {
    const denoms = curr === "EUR" ? new Array(500, 200, 100, 50, 20, 10, 5) : new Array(100, 50, 20, 10, 5, 1);
    const uArr: number[] = [];
    for (let mIdx = 0; mIdx < denoms.length; mIdx++) {
      const d = denoms[mIdx];
      const m = up.match(new RegExp("\\b" + d + "\\b", "g"));
      if (m && m.length > 0) {
        const count = dedup.length <= 1 ? 1 : Math.max(1, Math.round(m.length / 3));
        for (let n = 0; n < count; n++) uArr.push(d);
      }
    }
    singleDenom = uArr[0] || 0;
    estTotal = uArr.length === dedup.length && dedup.length > 0
      ? uArr.reduce((a, b) => a + b, 0)
      : (uArr[0] || 0) * Math.max(1, dedup.length);
  }

  return {
    curr,
    dedup,
    singleDenom,
    estTotal,
  };
}
