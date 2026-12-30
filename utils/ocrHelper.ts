export function analyzeBanknotes(rawText: string, serials: string[]) {
  const up = String(rawText || "").toUpperCase();
  const cleanText = up.replace(/[|]/g, "I");

  let curr = "USD";
  if (/BANQUE|LIBAN|LIVRES?|LBP|مصرف|ليرة|لبنان/i.test(cleanText) && !/DOLLAR|FEDERAL|AMERICA/i.test(cleanText)) {
    curr = "LBP";
  } else if (/EURO|EUR|€/.test(cleanText)) {
    curr = "EUR";
  }

  const seenDigits = new Set<string>();
  const dedup: string[] = [];
  for (const s of serials || []) {
    const norm = String(s || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    const digits = norm.replace(/\D/g, "");
    if (digits.length >= 7 && !seenDigits.has(digits)) {
      seenDigits.add(digits);
      dedup.push(norm);
    }
  }

  let singleDenom = 0;
  let estTotal = 0;

  if (curr === "USD") {
    // إزالة الأرقام التسلسلية والسنوات من النص لتنظيف أرقام الزوايا
    let body = cleanText;
    for (const sn of dedup) {
      body = body.split(sn).join(" ");
      const digitsOnly = sn.replace(/\D/g, "");
      if (digitsOnly) body = body.split(digitsOnly).join(" ");
    }
    body = body.replace(/\b(19|20)\d{2}[A-Z]?\b/g, " ");

    const detectedNotes: number[] = [];

    // 1. رصد الفئات من الكلمات الإنجليزية (حتى لو كانت مقطوعة جزئياً)
    const wordChecks: Array<[RegExp, number]> = [
      [/ONE\s*HUNDRED|100\s*DOLLAR/g, 100],
      [/FIFT[YI]\s*DOLLAR|50\s*DOLLAR/g, 50],
      [/TWENT[YI]|20\s*DOLLAR/g, 20],
      [/TEN\s*DOLLAR|10\s*DOLLAR/g, 10],
      [/FIVE\s*DOLLAR|5\s*DOLLAR/g, 5],
      [/ONE\s*DOLLAR|1\s*DOLLAR|\bIN\s+GOD\s+WE\s+TRUST\b[\s\S]{0,40}\bONE\b/g, 1],
    ];

    for (const [rx, val] of wordChecks) {
      const m = body.match(rx);
      if (m) {
        for (let i = 0; i < m.length; i++) {
          if (!detectedNotes.includes(val)) detectedNotes.push(val);
        }
      }
    }

    // 2. رصد أرقام الزوايا (100, 50, 20, 10, 5, 1) الملتصقة أو المنفصلة
    // دعم قراءة رقم 1 حتى لو التقطه OCR كـ I أو l بجانب الزوايا، مع استبعاد B2
    const cleanedCorners = body.replace(/\b[A-Z]2\b/g, " ");
    const numTokens = cleanedCorners.match(/(?<![0-9])(100|50|20|10|5|1)(?![0-9])/g) || new Array();
    if (!numTokens.includes("1") && /\bONE\b|WASHINGTON|FEDERAL\s+RESERVE\s+NOTE[\s\S]{0,80}\b1\b/i.test(cleanedCorners)) {
      numTokens.push("1");
    }
    const freq: Record<number, number> = { 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 };
    for (const tok of numTokens) {
      const v = Number(tok);
      if (freq[v] !== undefined) freq[v]++;
    }

    // ترتيب الفئات المرصودة حسب التكرار والقيمة
    const candidates = [100, 50, 20, 10, 5, 1]
      .filter((v) => freq[v] > 0)
      .sort((a, b) => freq[b] - freq[a] || b - a);

    for (const c of candidates) {
      if (detectedNotes.length >= Math.max(1, dedup.length)) break;
      if (!detectedNotes.includes(c)) {
        detectedNotes.push(c);
      }
    }

    // إذا كان عدد الأوراق المرصودة بالتسلسلي أكبر من الفئات المميزة (مثلاً ورقتان من نفس الفئة 20$ + 20$)
    while (detectedNotes.length > 0 && detectedNotes.length < dedup.length) {
      detectedNotes.push(detectedNotes[0]);
    }

    if (detectedNotes.length > 0) {
      estTotal = detectedNotes.reduce((sum, x) => sum + x, 0);
      singleDenom = detectedNotes.length === 1 ? detectedNotes[0] : estTotal;
    }
  } else if (curr === "LBP") {
    const lbpDenoms = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    const foundLbp: number[] = new Array();
    const compactNumText = cleanText.replace(/[,\.\s]/g, "");
    const shortLbpMap: Record<string, number> = { "100": 100000, "50": 50000, "20": 20000, "10": 10000, "5": 5000, "1": 1000 };
    for (const d of lbpDenoms) {
      if (compactNumText.includes(String(d))) {
        foundLbp.push(d);
      }
    }
    if (foundLbp.length === 0) {
      for (const k of ["100", "50", "20", "10", "5", "1"]) {
        if (new RegExp("(?<![0-9])" + k + "(?![0-9])").test(cleanText)) {
          foundLbp.push(shortLbpMap[k]);
          break;
        }
      }
    }
    if (foundLbp.length > 0) {
      const sliceCount = dedup.length > 0 ? Math.min(foundLbp.length, dedup.length) : foundLbp.length;
      const activeLbp = foundLbp.slice(0, sliceCount);
      while (activeLbp.length < dedup.length) {
        activeLbp.push(activeLbp[0]);
      }
      estTotal = activeLbp.reduce((sum, v) => sum + v, 0);
      singleDenom = activeLbp.length === 1 ? activeLbp[0] : estTotal;
    }
  }

  // إذا كانت الفئة >= 1000 (مثل 20000 أو 50000 أو 100000) فهي ليرة لبنانية LBP حتمياً
  if (estTotal >= 1000 || singleDenom >= 1000) {
    curr = "LBP";
  } else if (curr === "USD" && estTotal === 0) {
    const compactDigits = cleanText.replace(/[,\.\s]/g, "");
    const lbpList = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    const matchedLbp: number[] = new Array();
    for (const d of lbpList) {
      if (compactDigits.includes(String(d))) matchedLbp.push(d);
    }
    if (matchedLbp.length > 0) {
      curr = "LBP";
      const count = dedup.length > 0 ? Math.min(matchedLbp.length, dedup.length) : matchedLbp.length;
      const active = matchedLbp.slice(0, count);
      while (active.length < dedup.length) active.push(active[0]);
      estTotal = active.reduce((a, b) => a + b, 0);
      singleDenom = active.length === 1 ? active[0] : estTotal;
    }
  }
  return { curr, dedup, singleDenom, estTotal };
}
