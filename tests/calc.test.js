/* Calculator regression tests for index.html. Not part of the app.
   Run from the repo folder:  node tests/calc.test.js
   It copies num(), qfmt() and calcResult() out of index.html and checks
   them against known answers, so a change that breaks the maths shows up. */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

/* copy one top-level declaration (function or var) out of the page */
function grab(start) {
  var i = html.indexOf(start);
  if (i < 0) throw new Error("not found in index.html: " + start);
  if (start.indexOf("var ") === 0) return html.slice(i, html.indexOf(";", i) + 1);
  var depth = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) {
    if (html[j] === "{") depth++;
    else if (html[j] === "}" && --depth === 0) break;
  }
  return html.slice(i, j + 1);
}
var ctx = {};
vm.createContext(ctx);
vm.runInContext(["function num(", "function fmt(", "function qfmt(", "var METHODS=", "function calcResult("].map(grab).join("\n"), ctx);
var num = ctx.num, qfmt = ctx.qfmt, calc = ctx.calcResult;

var fails = 0, count = 0;
function check(name, ok) { count++; if (!ok) { fails++; console.log("FAIL " + name); } }
function near(a, b) { return Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)); }

/* reading numbers: dot is the decimal mark, comma only groups thousands */
check("2.5", num("2.5") === 2.5);
check("2,5 rejected", isNaN(num("2,5")));
check("2,840.5", num("2,840.5") === 2840.5);
check("negative rejected", isNaN(num("-3")));
check("blank", isNaN(num("")));

/* display: 4 significant figures */
[[0.0456, "0.0456"], [1.25, "1.25"], [10.49, "10.49"], [25.6, "25.6"], [1250, "1,250"],
 [1234, "1,234"], [12345, "12,350"], [0, "0"], [0.0001, "<0.001"]].forEach(function (t) {
  check("qfmt " + t[0], qfmt(t[0]) === t[1]);
});

var knap = { method: "foliar", sprayer: "knap", prod: "liquid" };
function w(o, extra) { var c = {}; for (var k in o) c[k] = o[k]; for (k in extra) c[k] = extra[k]; return c; }

/* knapsack and other sprayers: per litre of water */
var r = calc(w(knap, { tank: "200", dose: "2.5" }));
check("200 L x 2.5 mL/L = 500 mL", r && near(r.perTank, 500) && near(r.perL, 2.5));
r = calc(w(knap, { tank: "200", dunit: "bei", bei: "500" }));
check("200 L at 1:500 = 400 mL", r && near(r.perTank, 400) && r.bei === 500);
r = calc(w(knap, { tank: "20", dunit: "bei", bei: "1000" }));
check("20 L at 1:1000 = 20 mL", r && near(r.perTank, 20));
r = calc({ method: "drench", prod: "powder", tank: "100", dunit: "bei", bei: "800" });
check("powder 100 L at 1:800 = 125 g", r && near(r.perTank, 125) && near(r.perL, 1.25));
r = calc(w(knap, { tank: "16", dose: "2", n: "5" }));
check("total for 5 tanks", r && near(r.total, 160));
r = calc(w(knap, { tank: "16", dose: "2", n: "1.5" }));
check("1.5 tanks allowed", r && near(r.total, 48));
r = calc(w(knap, { tank: "16", dose: "2", n: "0" }));
check("0 tanks: no total", r && r.total === undefined);

/* drone: per acre, per litre of finished spray */
r = calc({ method: "foliar", sprayer: "drone", prod: "liquid", tank: "40", rate: "400", water: "4" });
check("drone 40 L, 400 mL/acre in 4 L/acre = 4,000 mL", r && near(r.perTank, 4000) && near(r.acres, 10));
r = calc({ method: "foliar", sprayer: "drone", prod: "liquid", tank: "40", rate: "400", water: "4", n: "3" });
check("3 drone tanks cover 30 acres", r && near(r.totalAcres, 30) && near(r.total, 12000));
r = calc(w(knap, { tank: "16", dose: "2", n: "3" }));
check("no acres for a knapsack", r && r.totalAcres === undefined);
r = calc({ method: "foliar", sprayer: "drone", prod: "liquid", tank: "1000000000", water: "0.0000000001",
  rate: "0.00000000000000000001", n: "1" + new Array(291).join("0") });
check("total acres too big to count is left out", r && isFinite(r.total) && r.totalAcres === undefined);

/* safety flags */
r = calc({ method: "foliar", sprayer: "drone", prod: "liquid", tank: "40", rate: "2840", water: "2" });
check("liquid over the tank is impossible", r && r.impossible === true);
r = calc({ method: "drench", prod: "powder", tank: "10", dose: "2000" });
check("powder never compared with tank litres", r && r.impossible === false && r.strong === true);
r = calc(w(knap, { tank: "16", dunit: "bei", bei: "3" }));
check("1:3 is very strong, not impossible", r && r.strong === true && !r.impossible);

/* no result without a full, known set of choices */
check("zero tank", calc(w(knap, { tank: "0", dose: "2" })) === null);
check("negative dose", calc(w(knap, { tank: "16", dose: "-2" })) === null);
check("no method", calc({ prod: "liquid", sprayer: "knap", tank: "16", dose: "2" }) === null);
check("unknown method", calc({ method: "spray", prod: "liquid", sprayer: "knap", tank: "16", dose: "2" }) === null);
check("no product", calc({ method: "drench", tank: "16", dose: "2" }) === null);
check("foliar without sprayer", calc({ method: "foliar", prod: "liquid", tank: "16", dose: "2" }) === null);
/* names that every object inherits are not valid choices */
["toString", "constructor", "hasOwnProperty", "__proto__"].forEach(function (k) {
  check("method " + k, calc({ method: k, prod: "liquid", sprayer: "knap", tank: "16", dose: "2" }) === null);
  check("product " + k, calc({ method: "drench", prod: k, tank: "16", dose: "2" }) === null);
  check("sprayer " + k, calc({ method: "foliar", prod: "liquid", sprayer: k, tank: "16", dose: "2" }) === null);
});
check("unknown dilution mode", calc(w(knap, { tank: "16", dose: "2", dunit: "percent" })) === null);
check("dilution mode perL", calc(w(knap, { tank: "16", dose: "2", dunit: "perL" })) !== null);

console.log(fails ? fails + " of " + count + " failed" : "all " + count + " calculator tests passed");
process.exit(fails ? 1 : 0);
