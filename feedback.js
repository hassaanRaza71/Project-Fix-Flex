// Fix the Flex - one-click autofill for the Course Feedback questions page.
// Fills every rating question with the answer you pick (and optionally the
// comment boxes). It never submits: you review the form and press Submit.

const FEEDBACK_PREF_KEY = "feedbackAutofillPrefs";

function fbText(node) {
  return (node?.textContent || "").replace(/\s+/g, " ").trim();
}

// Best-effort human label for a radio button: <label for>, wrapping <label>,
// the column header of the table cell it sits in, adjacent text, or value.
function radioLabel(radio) {
  if (radio.id) {
    const lbl = document.querySelector(`label[for="${CSS.escape(radio.id)}"]`);
    if (fbText(lbl)) return fbText(lbl);
  }
  const wrap = radio.closest("label");
  if (fbText(wrap)) return fbText(wrap);

  const cell = radio.closest("td, th");
  const table = cell?.closest("table");
  if (cell && table) {
    const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
    const header = headerRow?.cells[cell.cellIndex];
    if (header && headerRow !== cell.parentElement && fbText(header)) return fbText(header);
  }

  let sib = radio.nextSibling;
  while (sib && !fbText(sib)) sib = sib.nextSibling;
  if (sib && fbText(sib).length < 40) return fbText(sib);

  return (radio.value || "").trim();
}

function radioGroups() {
  const groups = new Map();
  document.querySelectorAll('input[type="radio"]').forEach(r => {
    if (!r.name || r.disabled) return;
    if (r.closest("#ftf-feedback-panel")) return;
    if (!groups.has(r.name)) groups.set(r.name, []);
    groups.get(r.name).push(r);
  });
  return [...groups.values()];
}

function commentBoxes() {
  // Only visible textareas: the portal also has hidden text inputs
  // (FB_text_offer, FB_text_Question_Id) carrying IDs that must not change.
  return Array.from(document.querySelectorAll("textarea"))
    .filter(t => !t.disabled && !t.readOnly && !t.closest("#ftf-feedback-panel") &&
      !t.classList.contains("m--hide") && t.offsetParent !== null);
}

// Answer choices, taken from the most common option list on the page.
function answerChoices(groups) {
  const counts = new Map();
  groups.forEach(g => {
    const key = JSON.stringify(g.map(radioLabel));
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  let best = null;
  let bestCount = 0;
  counts.forEach((c, k) => { if (c > bestCount) { best = k; bestCount = c; } });
  return best ? JSON.parse(best) : [];
}

function fire(el) {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function fillFeedback(choiceIndex, choiceLabel, comment) {
  let filled = 0;
  let skipped = 0;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");

  radioGroups().forEach(group => {
    // Prefer the option with the same label; fall back to the same position.
    const target = group.find(r => norm(radioLabel(r)) === norm(choiceLabel)) || group[choiceIndex];
    if (!target) { skipped++; return; }
    target.checked = true;
    target.click(); // lets the portal's own handlers/validation see it
    target.checked = true;
    fire(target);
    filled++;
  });

  if (comment) {
    commentBoxes().forEach(box => {
      if (box.value.trim()) return; // don't overwrite what you typed
      box.value = comment;
      fire(box);
    });
  }

  return { filled, skipped };
}

function buildFeedbackPanel() {
  const groups = radioGroups();
  if (groups.length === 0) return; // not a questions page

  const choices = answerChoices(groups);
  if (choices.length === 0) return;

  const panel = document.createElement("div");
  panel.id = "ftf-feedback-panel";

  const header = document.createElement("div");
  header.className = "ftf-fb-header";
  header.textContent = "⚡ Autofill Feedback";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "✕";
  close.title = "Close";
  close.addEventListener("click", () => panel.remove());
  header.appendChild(close);
  panel.appendChild(header);

  const body = document.createElement("div");
  body.className = "ftf-fb-body";

  const info = document.createElement("div");
  info.className = "ftf-fb-info";
  info.textContent = `${groups.length} question${groups.length === 1 ? "" : "s"} found`;
  body.appendChild(info);

  const selLabel = document.createElement("label");
  selLabel.textContent = "Answer all with";
  const select = document.createElement("select");
  choices.forEach((c, i) => {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = c || `Option ${i + 1}`;
    select.appendChild(opt);
  });
  selLabel.appendChild(select);
  body.appendChild(selLabel);

  const hasComments = commentBoxes().length > 0;
  let commentInput = null;
  if (hasComments) {
    const cLabel = document.createElement("label");
    cLabel.textContent = "Comment (optional, fills empty boxes)";
    commentInput = document.createElement("input");
    commentInput.type = "text";
    commentInput.placeholder = "e.g. Good course";
    cLabel.appendChild(commentInput);
    body.appendChild(cLabel);
  }

  const fillBtn = document.createElement("button");
  fillBtn.type = "button";
  fillBtn.className = "ftf-fb-fill";
  fillBtn.textContent = "Fill all questions";
  body.appendChild(fillBtn);

  const status = document.createElement("div");
  status.className = "ftf-fb-status";
  body.appendChild(status);

  panel.appendChild(body);
  document.body.appendChild(panel);

  // Restore last choice
  chrome.storage.local.get([FEEDBACK_PREF_KEY], (s) => {
    const prefs = s[FEEDBACK_PREF_KEY] || {};
    const idx = choices.findIndex(c => c === prefs.label);
    if (idx >= 0) select.value = String(idx);
    if (commentInput && prefs.comment) commentInput.value = prefs.comment;
  });

  fillBtn.addEventListener("click", () => {
    const idx = parseInt(select.value, 10);
    const label = choices[idx];
    const comment = commentInput ? commentInput.value.trim() : "";
    const { filled, skipped } = fillFeedback(idx, label, comment);

    chrome.storage.local.set({ [FEEDBACK_PREF_KEY]: { label, comment } });

    status.textContent = `Filled ${filled} question${filled === 1 ? "" : "s"}` +
      (skipped ? `, ${skipped} skipped` : "") +
      ". Review the form, then press the portal's Submit button.";
    status.className = "ftf-fb-status ftf-fb-ok";

    // Bring the portal's Submit button into view for review.
    const submit = document.querySelector('form button[type="submit"], form input[type="submit"]');
    if (submit) {
      submit.scrollIntoView({ behavior: "smooth", block: "center" });
      submit.classList.add("ftf-fb-submit-hint");
    }
  });
}

buildFeedbackPanel();
