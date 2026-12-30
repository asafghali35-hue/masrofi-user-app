function normalizeArabicDigits(str: string): string {
  const ar = "٠١٢٣٤٥٦٧٨٩";
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  return str
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)));
}

export function analyzeBanknotes(up: string, combined: string[]) {
  const normUp = normalizeArabicDigits(String(up || "")).toUpperCase();
  const cleanText = normUp
    .replace(/\b100\b/g, "100")
    .replace(/\b50\b/g, "50")
    .replace(/\b20\b/g, "20")
    .replace(/\b10\b/g, "10")
    .replace(/\b500\b/g, "500")
    .replace(/\b200\b/g, "200");

  // إزالة الأرقام التسلسلية والأرقام الطويلة وسنوات الطباعة حتى لا تلتبس مع فئة الورقة
  let denomText = cleanText.replace(/[A-Z\u0621-\u064A]{1,2}[\s\-]*\d{6,12}[\s\-]*[A-Z\u0621-\u064A]?/g, " ");
  denomText = denomText.replace(/\b\d{6,}\b/g, " ");
  denomText = denomText.replace(/\b(19\d{2}|20[0-3]\d)\b/g, " ");
  denomText = denomText.replace(/\b[A-Z]\d{1,3}\b/g, " ");

  const isLbp = /BANQUE DU LIBAN|LIVRES|ليرة|لبنانية|مصرف لبنان|100[,.]?000|50[,.]?000|20[,.]?000|10[,.]?000|5[,.]?000|1[,.]?000/.test(cleanText);
  const isSar = !isLbp && /SAUDI|RIYAL|SAMA|السعودي|ريال|مؤسسة النقد/.test(cleanText);
  const isAed = !isLbp && !isSar && /EMIRATES|DIRHAM|درهم|الإمارات|المصرف المركزي/.test(cleanText);
  const isGbp = !isLbp && !isSar && !isAed && /BANK OF ENGLAND|STERLING|POUNDS?\b|£/.test(cleanText) && !/EGYPT|المصري/.test(cleanText);
  const isEgp = !isLbp && !isSar && !isAed && !isGbp && /EGYPT|POUND|جنيه|المصري/.test(cleanText);
  const isEur = !isLbp && !isSar && !isAed && !isGbp && !isEgp && (/EURO|EYPO|EBPO|BCE|ECB|EZB|EKT|EKP|€/.test(cleanText) || combined.some((s) => /^[A-Z]{1,2}\d{9,11}$/i.test(String(s || "").trim())));
  const hasUsdSerial = combined.some((s) => /^[A-Z]{1,2}\d{8}[A-Z]?$/i.test(String(s || "").trim()));
  const hasUsdWords = /HUNDRED|FIFTY|TWENTY|TEN DOLLARS|FIVE DOLLARS|TWO DOLLARS|ONE DOLLAR|UNITED STATES|FEDERAL RESERVE|\$/.test(cleanText);
  const hasUsdDenom = /\b(100|50|20|10|5|2|1)\b/.test(denomText);
  const isUsd = !isLbp && !isSar && !isAed && !isGbp && !isEgp && !isEur && (hasUsdWords || hasUsdSerial || hasUsdDenom);

  const curr = isLbp ? "LBP" : isSar ? "SAR" : isAed ? "AED" : isGbp ? "GBP" : isEgp ? "EGP" : isEur ? "EUR" : isUsd ? "USD" : "";

  const seenD: Record<string, boolean> = {};
  const dedup: string[] = [];
  for (let i = 0; i < combined.length; i++) {
    const sn = normalizeArabicDigits(String(combined[i] || "")).trim();
    if (!sn) continue;
    const dg = sn.replace(/\D/g, "");
    if (dg.length >= 7) {
      if (seenD[dg]) continue;
      seenD[dg] = true;
    }
    dedup.push(sn);
  }
  // في الأوراق التي تحتوي على نفس السيريال مرتين (مثل الدولار الأمريكي بأرقام مختلفة في اليسار/اليمين)، نُبقي السيريال الأساسي الأول
  const primaryDedup = dedup.length > 1 && curr === "USD" ? [dedup[0]] : dedup;

  let singleDenom = 0;
  let estTotal = 0;

  if (curr === "LBP") {
    const lbpList = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    for (let j = 0; j < lbpList.length; j++) {
      const val = lbpList[j];
      const plain = String(val);
      const formatted = val.toLocaleString("en-US");
      const rx = new RegExp("(?:\\b" + plain + "\\b|" + formatted.replace(",", "[,\\.\\s]?") + ")", "g");
      if (rx.test(denomText)) {
        singleDenom = val;
        break;
      }
    }
    // دعم الأرقام المختصرة بجانب كلمة ألف / MILLE في الليرة اللبنانية
    if (singleDenom === 0 && /ألف|آلاف|MILLE/.test(cleanText)) {
      const shortLbp = new Array(100, 50, 20, 10, 5, 1);
      for (const sVal of shortLbp) {
        if (new RegExp("\\b" + sVal + "\\b").test(denomText)) {
          singleDenom = sVal * 1000;
          break;
        }
      }
    }
    estTotal = singleDenom;
  } else if (curr) {
    let denoms = new Array(100, 50, 20, 10, 5, 2, 1);
    if (curr === "EUR") denoms = new Array(500, 200, 100, 50, 20, 10, 5);
    else if (curr === "GBP") denoms = new Array(50, 20, 10, 5);
    else if (curr === "SAR" || curr === "AED") denoms = new Array(1000, 500, 200, 100, 50, 20, 10, 5, 1);
    else if (curr === "EGP") denoms = new Array(200, 100, 50, 20, 10, 5, 1);

    const wordMap: Record<number, RegExp> = {
      100: /\b(ONE\s+HUNDRED|HUNDRED\s+DOLLARS|HUNDRED\s+POUNDS|مائة|مئة)\b/,
      50: /\b(FIFTY\s+DOLLARS|FIFTY\s+POUNDS|FIFTY|خمسون|خمسين)\b/,
      20: /\b(TWENTY\s+DOLLARS|TWENTY\s+POUNDS|TWENTY|عشرون|عشرين)\b/,
      10: /\b(TEN\s+DOLLARS|TEN\s+POUNDS|عشرة|عشر)\b/,
      5: /\b(FIVE\s+DOLLARS|FIVE\s+POUNDS|خمسة|خمس)\b/,
      2: /\b(TWO\s+DOLLARS)\b/,
      1: /\b(ONE\s+DOLLAR|ONE\s+POUND|واحد)\b/,
    };

    // 1. الأولوية القصوى للكلمات المكتوبة على الورقة (مثل ONE DOLLAR أو TWENTY DOLLARS)
    for (const d of denoms) {
      if (wordMap[d] && wordMap[d].test(cleanText)) {
        singleDenom = d;
        break;
      }
    }

    // 2. إذا لم تُقرأ الكلمة، نختار الفئة الأكثر تكراراً في زوايا الورقة
    if (singleDenom === 0) {
      let bestDenom = 0;

    if (/\bONE\s+DOLLAR\b|\bTHE\s+UNITED\s+STATES\s+OF\s+AMERICA[\s\S]{0,60}\bONE\b/i.test(denomText)) {
      bestDenom = 1;
    } else if (/\bFIVE\s+DOLLARS\b/i.test(denomText)) {
      bestDenom = 5;
    } else if (/\bTEN\s+DOLLARS\b/i.test(denomText)) {
      bestDenom = 10;
    } else if (/\bTWENTY\s+DOLLARS\b/i.test(denomText)) {
      bestDenom = 20;
    } else if (/\bFIFTY\s+DOLLARS\b/i.test(denomText)) {
      bestDenom = 50;
    } else if (/\bONE\s+HUNDRED\s+DOLLARS\b|\b100\s+DOLLARS\b/i.test(denomText)) {
      bestDenom = 100;
    }

    if (!bestDenom) {
      let bestScore = 0;
      const validDenoms = [1, 5, 10, 20, 50, 100];
      for (const d of validDenoms) {
        const matches = denomText.match(new RegExp("\\b" + d + "\\b", "g")) || [];
        if (matches.length > bestScore) {
          bestScore = matches.length;
          bestDenom = d;
        }
      }
    }

    singleDenom = bestDenom;
    estTotal = singleDenom;
  } else if (curr) {
    let denoms = new Array(100, 50, 20, 10, 5, 2, 1);
    if (curr === "EUR") denoms = new Array(500, 200, 100, 50, 20, 10, 5);
    else if (curr === "GBP") denoms = new Array(50, 20, 10, 5);
    else if (curr === "SAR" || curr === "AED") denoms = new Array(1000, 500, 200, 100, 50, 20, 10, 5, 1);
    else if (curr === "EGP") denoms = new Array(200, 100, 50, 20, 10, 5, 1);

    const wordMap: Record<number, RegExp> = {
      100: /\b(ONE\s+HUNDRED|HUNDRED\s+DOLLARS|HUNDRED\s+POUNDS|مائة|مئة)\b/,
      50: /\b(FIFTY\s+DOLLARS|FIFTY\s+POUNDS|FIFTY|خمسون|خمسين)\b/,
      20: /\b(TWENTY\s+DOLLARS|TWENTY\s+POUNDS|TWENTY|عشرون|عشرين)\b/,
      10: /\b(TEN\s+DOLLARS|TEN\s+POUNDS|عشرة|عشر)\b/,
      5: /\b(FIVE\s+DOLLARS|FIVE\s+POUNDS|خمسة|خمس)\b/,
      2: /\b(TWO\s+DOLLARS)\b/,
      1: /\b(ONE\s+DOLLAR|ONE\s+POUND|واحد)\b/,
    };

    // 1. الأولوية القصوى للكلمات المكتوبة على الورقة (مثل ONE DOLLAR أو TWENTY DOLLARS)
    for (const d of denoms) {
      if (wordMap[d] && wordMap[d].test(cleanText)) {
        singleDenom = d;
        break;
      }
    }

    // 2. إذا لم تُقرأ الكلمة، نختار الفئة الأكثر تكراراً في زوايا الورقة
    if (singleDenom === 0) {
      let bestDenom = 0;
      let bestScore = 0;
      for (const d of denoms) {
        const matches = denomText.match(new RegExp("\\b" + d + "\\b", "g")) || [];
        if (matches.length > bestScore) {
          bestScore = matches.length;
          bestDenom = d;
        }
      }
      singleDenom = bestDenom;
    }

    estTotal = singleDenom;
  }
  }

  return {
    curr,
    dedup: primaryDedup,
    singleDenom,
    estTotal,
  };
}
