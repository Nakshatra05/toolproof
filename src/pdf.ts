import type { Run } from "./records";
import { pct, avg, advice, show, observed, seconds } from "./records";
import { jsPDF } from "jspdf";
export async function pdf(rows: Run[]) {
  await document.fonts.ready;
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const canvas = document.createElement("canvas");
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext("2d")!;
  let y = 0,
    page = 0;
  function start() {
    ctx.fillStyle = "#fffdf5";
    ctx.fillRect(0, 0, 1190, 1684);
    ctx.fillStyle = "#b68afc";
    ctx.fillRect(0, 0, 1190, 122);
    ctx.fillStyle = "#151413";
    ctx.fillRect(0, 120, 1190, 5);
    ctx.font = '800 54px "Bricolage Grotesque Variable"';
    ctx.fillText("Toolproof", 64, 78);
    ctx.font = "bold 22px monospace";
    ctx.fillText("DISPATCH REPORT  /  " + ++page, 812, 72);
    ctx.fillText(
      "Unsigned snapshot   •   Local export   •   " +
        new Date().toISOString().slice(0, 10),
      64,
      1628,
    );
    y = 181;
  }
  function finish() {
    if (page > 1) doc.addPage();
    doc.addImage(canvas.toDataURL("image/jpeg", 0.91), "JPEG", 0, 0, 595, 842);
  }
  function line(s: string, bold = false) {
    const font =
      (bold ? "800 30" : "500 26") + 'px "DM Sans Variable", sans-serif';
    const put = (v: string) => {
      if (y > 1540) {
        finish();
        start();
      }
      ctx.font = font;
      ctx.fillText(v, 64, y);
      y += 40;
    };
    ctx.font = font;
    for (const part of s.split("\n")) {
      let row = "";
      for (const ch of part) {
        if (ctx.measureText(row + ch).width > 1055) {
          put(row);
          row = "";
        }
        row += ch;
      }
      put(row);
    }
    y += 10;
  }
  for (const [i, r] of rows.entries()) {
    start();
    const d = r.report;
    line(
      "Batch   /   " +
        rows.length +
        " runs     " +
        pct(rows) +
        " passed     " +
        avg(rows) +
        " mean",
      true,
    );
    ctx.fillStyle = d.verdict === "pass" ? "#c4fb53" : "#ffb290";
    ctx.fillRect(62, y - 30, 1064, 58);
    ctx.fillStyle = "#151413";
    y += 9;
    line(
      "  " +
        (i + 1) +
        "   " +
        d.verdict.toUpperCase() +
        "   /   " +
        seconds(d.elapsed) +
        "   /   " +
        (r.input.policy || "observe"),
      true,
    );
    line(d.model + "   •   OpenMinion " + d.sdk);
    line(d.timestamp + "   /   Run " + d.run);
    line("User messages", true);
    line([...(r.input.context || []), r.input.prompt].join("\n"));
    line("Expected   /   " + show(r.input.expected), true);
    line("Captured   /   " + observed(r), true);
    line("Reply   /   " + d.response);
    line("Review   /   " + advice(r));
    line("Evidence", true);
    line("Case SHA-256   " + d.fingerprint);
    line(
      "Model calls   " +
        d.usage.llm_calls +
        "     Guard stops   " +
        (d.interceptions?.length || 0),
    );
    line(
      d.events
        .map(
          (e) =>
            seconds(e.ms) +
            " " +
            e.label +
            (e.call ? " " + show(e.call) : "") +
            (e.proposed?.length ? " " + e.proposed.join(", ") : ""),
        )
        .join("   →   "),
    );
    finish();
  }
  doc.save("toolproof-report.pdf");
}
