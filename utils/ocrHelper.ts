export function analyzeBanknotes(rawText: string, serials: string[]) {
  const up = String(rawText || "").toUpperCase();
  const cleanText = up.replace(/[|]/g, "I");

  let curr = "USD";
  if (/BANQUE|LIBAN|LIVRES?|LBP|مصرف|ليرة|لبنان/i.test(cleanText) && !/DOLLAR|FEDERAL|AMERICA/i.test(cleanText)) {
    curr = "LBP";
  } else if (/EURO|EUR|€/.test(cleanText)) {
    curr = "EUR";
  }

  // إزالة التكرار والأجزاء المقطوعة من نفس الرقم التسلسلي (مثلاً 4266428 جزء من 994266428)
  const rawCleaned: string[] = new Array();
  for (const s of serials || new Array()) {
    const norm = String(s || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    const digits = norm.replace(/\D/g, "");
    if (digits.length >= 7 && !rawCleaned.includes(norm)) {
      rawCleaned.push(norm);
    }
  }
  // ترتيب من الأطول للأقصر حتى نحتفظ بالرقم الكامل ونستبعد المقطوع
  rawCleaned.sort((a, b) => b.length - a.length);
  const dedup: string[] = new Array();
  for (const cand of rawCleaned) {
    const candDigits = cand.replace(/\D/g, "");
    const isSubOrDup = dedup.some((kept) => {
      const keptDigits = kept.replace(/\D/g, "");
      return keptDigits === candDigits || keptDigits.includes(candDigits);
    });
    if (!isSubOrDup) dedup.push(cand);
  }

  let singleDenom = 0;
  let estTotal = 0;

  if (curr === "USD") {
    let body = cleanText;
    for (const sn of dedup) {
      body = body.split(sn).join(" ");
      const dOnly = sn.replace(/\D/g, "");
      if (dOnly) body = body.split(dOnly).join(" ");
    }
    body = body.replace(/\b(19|20)\d{2}[A-Z]?\b/g, " ");

    const detectedNotes: number[] = new Array();
    const wordChecks: Array<[RegExp, number]> = [
      [/ONE\s*HUNDRED|100\s*DOLLAR/g, 100],
      [/FIFT[YI]\s*DOLLAR|50\s*DOLLAR/g, 50],
      [/TWENT[YI]|20\s*DOLLAR/g, 20],
      [/TEN\s*DOLLAR|10\s*DOLLAR/g, 10],
      [/FIVE\s*DOLLAR|5\s*DOLLAR/g, 5],
      [/ONE\s*DOLLAR|1\s*DOLLAR/g, 1],
    ];
    for (const [rx, val] of wordChecks) {
      if (rx.test(body) && !detectedNotes.includes(val)) detectedNotes.push(val);
    }
    const cleanedCorners = body.replace(/\b[A-Z]2\b/g, " ");
    const numTokens = cleanedCorners.match(/(?<![0-9])(100|50|20|10|5|1)(?![0-9])/g) || new Array();
    const freq: Record<number, number> = { 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 };
    for (const tok of numTokens) {
      const v = Number(tok);
      if (freq[v] !== undefined) freq[v]++;
    }
    const candidates = new Array(100, 50, 20, 10, 5, 1).filter((v) => freq[v] > 0).sort((a, b) => freq[b] - freq[a] || b - a);
    for (const c of candidates) {
      if (detectedNotes.length >= Math.max(1, dedup.length)) break;
      if (!detectedNotes.includes(c)) detectedNotes.push(c);
    }
    while (detectedNotes.length > 0 && detectedNotes.length < dedup.length) {
      detectedNotes.push(detectedNotes[0]);
    }
    if (detectedNotes.length > 0) {
      const sliceCount = dedup.length > 0 ? Math.min(detectedNotes.length, dedup.length) : 1;
      const active = detectedNotes.slice(0, sliceCount);
      estTotal = active.reduce((s, x) => s + x, 0);
      singleDenom = active.length === 1 ? active[0] : estTotal;
    }
  } else if (curr === "LBP") {
    const lbpDenoms = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    const foundLbp: number[] = new Array();
    const compactNumText = cleanText.replace(/[,\.\s]/g, "");
    for (const d of lbpDenoms) {
      if (compactNumText.includes(String(d))) foundLbp.push(d);
    }
    if (foundLbp.length === 0) {
      const shortMap: Record<string, number> = { "100": 100000, "50": 50000, "20": 20000, "10": 10000, "5": 5000, "1": 1000 };
      for (const k of new Array("100", "50", "20", "10", "5", "1")) {
        if (new RegExp("(?<![0-9])" + k + "(?![0-9])").test(cleanText)) {
          foundLbp.push(shortMap[k]);
          break;
        }
      }
    }
    if (foundLbp.length > 0) {
      const sliceCount = dedup.length > 0 ? Math.min(foundLbp.length, dedup.length) : foundLbp.length;
      const activeLbp = foundLbp.slice(0, sliceCount);
      while (activeLbp.length < dedup.length) activeLbp.push(activeLbp[0]);
      estTotal = activeLbp.reduce((s, v) => s + v, 0);
      singleDenom = activeLbp.length === 1 ? activeLbp[0] : estTotal;
    }
  }

  if (estTotal >= 1000 || singleDenom >= 1000) curr = "LBP";
  return { curr, dedup, singleDenom, estTotal };
}
