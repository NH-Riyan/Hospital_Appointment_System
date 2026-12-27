import Swal from "../../utils/swal";

const RISK_LABEL = { high: "High risk", medium: "Caution", low: "Low risk" };
const RISK_COLOR = { high: "#873434", medium: "#7a4614", low: "#52686d" };

// Built from DOM nodes with textContent: AI text never becomes HTML.
const warningList = (warnings) => {
  const wrap = document.createElement("div");
  wrap.style.textAlign = "left";
  const ul = document.createElement("ul");
  ul.style.cssText = "list-style:none;padding:0;margin:0;display:grid;gap:10px";
  for (const w of warnings) {
    const li = document.createElement("li");
    li.style.cssText = "border:1px solid #dce4e2;border-radius:10px;padding:10px 12px";
    const head = document.createElement("p");
    head.style.cssText = "margin:0;font-weight:600;color:#102a2e";
    head.textContent = `${w.medicine} — ${w.concern}`;
    const risk = document.createElement("span");
    risk.style.cssText = `margin-left:8px;font-size:12px;font-weight:600;color:${RISK_COLOR[w.risk]}`;
    risk.textContent = RISK_LABEL[w.risk] ?? w.risk;
    head.appendChild(risk);
    const reason = document.createElement("p");
    reason.style.cssText = "margin:4px 0 0;font-size:14px;color:#52686d";
    reason.textContent = w.reason;
    li.append(head, reason);
    ul.appendChild(li);
  }
  const note = document.createElement("p");
  note.style.cssText = "margin:12px 0 0;font-size:13px;color:#52686d";
  note.textContent = "AI check from the patient's own notes. It can miss things or be wrong: use your judgement.";
  wrap.append(ul, note);
  return wrap;
};

/** Resolves true when the doctor chooses to save anyway. */
export const confirmAiWarnings = async (warnings) => {
  const res = await Swal.fire({
    title: warnings.length === 1 ? "1 possible safety concern" : `${warnings.length} possible safety concerns`,
    html: warningList(warnings),
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Save anyway",
    cancelButtonText: "Go back and change",
    confirmButtonColor: "#a33d3d",
    focusCancel: true,
    width: 560,
  });
  return res.isConfirmed;
};
