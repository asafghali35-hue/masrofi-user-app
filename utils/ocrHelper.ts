export function analyzeBanknotes(up: string, combined: string[]) {
  const cleanText = String(up || "").toUpperCase()
    .replace(/\b1OO\b/g, "100")
    .replace(/\b5O\b/g, "50")
    .replace(/\b2O\b/g, "20")
    .replace(/\b1O\b/g, "10")
    .replace(/\b5OO\b/g, "500")
    .replace(/\b2OO\b/g, "200");

  let denomText = cleanText.replace(/[A-Z\u0621-\u064A]{1,2}[\s\-]*\d{7,11}[\s\-]*[A-Z\u0621-\u064A]?/g, " ");
  denomText = denomText.replace(/\b(19\d{2}|20[0-3]\d)\b/g, " ");
  denomText = denomText.replace(/\b[A-Z]\d{1,2}\b/g, " ");

  const isLbp = /BANQUE DU LIBAN|LIVRES|100,000|50,000|20,000|10,000|5,000|1,000|100000|50000|20000|10000|5000|1000|ليرة|مصرف لبنان/.test(cleanText);
  const isSar = !isLbp && /SAUDI|RIYAL|SAMA|ريال|السعودي|مؤسسة النقد/.test(cleanText);
  const isAed = !isLbp && !isSar && /EMIRATES|DIRHAM|درهم|الإمارات/.test(cleanText);
  const isEgp = !isLbp && !isSar && !isAed && /EGYPT|POUND|جنيه|المصري/.test(cleanText);
  const isEur = !isLbp && !isSar && !isAed && !isEgp && (/EURO|EYPO|BCE|ECB|EZB|EKT|EKP|€/.test(cleanText) || combined.some((s) => /^[A-Z]{1,2}\d{9,11}$/i.test(String(s || "").trim())));
  const hasUsdSerial = combined.some((s) => /^[A-Z]{1,2}\d{8}[A-Z]?$/i.test(String(s || "").trim()));
  const hasUsdWords = /HUNDRED|FIFTY|TWENTY|TEN DOLLARS|FIVE DOLLARS|TWO DOLLARS|ONE DOLLAR|DOLLAR|UNITED STATES|FEDERAL RESERVE|\$/.test(cleanText);
  const hasUsdDenom = /\b(100|50|20|10|5|2|1)\b/.test(denomText);
  const isUsd = !isLbp && !isSar && !isAed && !isEgp && !isEur && (hasUsdWords || hasUsdSerial || hasUsdDenom);

  const curr = isLbp ? "LBP" : isSar ? "SAR" : isAed ? "AED" : isEgp ? "EGP" : isEur ? "EUR" : isUsd ? "USD" : "";

  const seenD: Record<string, boolean> = {};
  const dedup: string[] = [];
  for (let i = 0; i < combined.length; i++) {
    const sn = String(combined[i] || "").trim();
    if (!sn) continue;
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
      const matches = denomText.match(rx);
      if (matches && matches.length > 0) {
        const qty = dedup.length <= 1 ? 1 : Math.max(1, Math.round(matches.length / 2));
        for (let k = 0; k < qty; k++) lArr.push(val);
      }
    }
    singleDenom = lArr[0] || 0;
    estTotal = lArr.length === dedup.length && dedup.length > 0
      ? lArr.reduce((a, b) => a + b, 0)
      : (lArr[0] || 0) * Math.max(1, dedup.length);
  } else if (curr) {
    let denoms = new Array(100, 50, 20, 10, 5, 2, 1);
    if (curr === "EUR") denoms = new Array(500, 200, 100, 50, 20, 10, 5);
    else if (curr === "SAR" || curr === "AED") denoms = new Array(1000, 500, 200, 100, 50, 20, 10, 5, 1);
    else if (curr === "EGP") denoms = new Array(200, 100, 50, 20, 10, 5, 1);

    const wordMap: Record<number, RegExp> = {
      100: /\bHUNDRED\b/g,
      50: /\bFIFTY\b/g,
      20: /\bTWENTY\b/g,
      10: /\bTEN DOLLARS\b/g,
      5: /\bFIVE DOLLARS\b/g,
      2: /\bTWO DOLLARS\b/g,
      1: /\bONE DOLLAR\b/g,
    };

    const uArr: number[] = [];
    for (let mIdx = 0; mIdx < denoms.length; mIdx++) {
      const d = denoms[mIdx];
      if (curr === "USD" && d === 1 && uArr.length > 0 && !/\bONE DOLLAR\b/.test(cleanText)) continue;
      const numMatches = denomText.match(new RegExp("\\b" + d + "\\b", "g")) || [];
      const wordMatches = (curr === "USD" && wordMap[d]) ? (cleanText.match(wordMap[d]) || []) : [];
      const totalHits = numMatches.length + wordMatches.length;
      if (totalHits > 0) {
        const div = curr === "USD" ? 3 : 2;
        const count = dedup.length <= 1 ? 1 : Math.max(1, Math.round(totalHits / div));
        for (let n = 0; n < count; n++) uArr.push(d);
      }
    }
    singleDenom = uArr[0] || 0;
    if (uArr.length === 1 && dedup.length > 1) {
      estTotal = uArr[0] * dedup.length;
    } else if (uArr.length === dedup.length && dedup.length > 0) {
      estTotal = uArr.reduce((a, b) => a + b, 0);
    } else if (uArr.length > 0) {
      estTotal = uArr.reduce((a, b) => a + b, 0);
    }
  }

  return {
    curr,
    dedup,
    singleDenom,
    estTotal,
  };
}
