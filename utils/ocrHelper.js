function analyzeBanknotes(up, combined) {
  var isLbp = /BANQUE DU LIBAN|LIVRES|100,000|50,000|20,000|10,000|5,000|1,000|100000|50000|20000|10000|5000|1000|ليرة|مصرف لبنان/.test(up);
  var isEur = /EURO|EYPO|BCE|ECB|EZB|EKT|EKP|€/.test(up);
  var isUsd = /UNITED STATES|FEDERAL RESERVE|DOLLAR|ONE HUNDRED|FIFTY DOLLARS|TWENTY DOLLARS|TEN DOLLARS|FIVE DOLLARS|TWO DOLLARS|ONE DOLLAR|\$/.test(up);
  var curr = isLbp ? "LBP" : isEur ? "EUR" : isUsd ? "USD" : "";

  var seenD = {};
  var dedup = new Array();
  for (var i = 0; i < combined.length; i++) {
    var sn = String(combined[i] || "");
    var dg = sn.replace(/\D/g, "");
    if (dg.length >= 7) {
      if (seenD[dg]) continue;
      seenD[dg] = true;
    }
    dedup.push(sn);
  }

  var singleDenom = 0;
  var estTotal = 0;

  if (curr === "LBP") {
    var lbpList = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    var lArr = new Array();
    for (var j = 0; j < lbpList.length; j++) {
      var val = lbpList[j];
      var formatted = val.toLocaleString("en-US");
      var rx = new RegExp("(?:" + formatted.replace(",", ",?") + ")", "g");
      var matches = up.match(rx);
      if (matches && matches.length > 0) {
        var qty = dedup.length <= 1 ? 1 : Math.max(1, Math.round(matches.length / 2));
        for (var k = 0; k < qty; k++) lArr.push(val);
      }
    }
    singleDenom = lArr[0] || 0;
    estTotal = lArr.length === dedup.length && dedup.length > 0
      ? lArr.reduce(function(a, b) { return a + b; }, 0)
      : (lArr[0] || 0) * Math.max(1, dedup.length);
  } else if (curr === "EUR" || curr === "USD") {
    var denoms = curr === "EUR" ? new Array(500, 200, 100, 50, 20, 10, 5) : new Array(100, 50, 20, 10, 5, 1);
    var uArr = new Array();
    for (var mIdx = 0; mIdx < denoms.length; mIdx++) {
      var d = denoms[mIdx];
      var m = up.match(new RegExp("\\b" + d + "\\b", "g"));
      if (m && m.length > 0) {
        var count = dedup.length <= 1 ? 1 : Math.max(1, Math.round(m.length / 3));
        for (var n = 0; n < count; n++) uArr.push(d);
      }
    }
    singleDenom = uArr[0] || 0;
    estTotal = uArr.length === dedup.length && dedup.length > 0
      ? uArr.reduce(function(a, b) { return a + b; }, 0)
      : (uArr[0] || 0) * Math.max(1, dedup.length);
  }

  return {
    curr: curr,
    dedup: dedup,
    singleDenom: singleDenom,
    estTotal: estTotal
  };
}

module.exports = { analyzeBanknotes: analyzeBanknotes };
