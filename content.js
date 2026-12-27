// Fix the Flex - live GPA on the FlexStudent "Student Marks" page.

// ---------------------------------------------------------------------------
// Grading scale
// ---------------------------------------------------------------------------

// FAST absolute grading. This is the default; students in relatively graded
// courses can override the cutoffs (for every course, or course by course).
const GRADES = [
  { letter: "A+", gpa: 4.00, cutoff: 90 },
  { letter: "A",  gpa: 4.00, cutoff: 86 },
  { letter: "A-", gpa: 3.67, cutoff: 82 },
  { letter: "B+", gpa: 3.33, cutoff: 78 },
  { letter: "B",  gpa: 3.00, cutoff: 74 },
  { letter: "B-", gpa: 2.67, cutoff: 70 },
  { letter: "C+", gpa: 2.33, cutoff: 66 },
  { letter: "C",  gpa: 2.00, cutoff: 62 },
  { letter: "C-", gpa: 1.67, cutoff: 58 },
  { letter: "D+", gpa: 1.33, cutoff: 54 },
  { letter: "D",  gpa: 1.00, cutoff: 50 }
];
const FAIL_GRADE = { letter: "F", gpa: 0.00 };
const OFFICIAL_CUTOFFS = GRADES.map(g => g.cutoff);

// Stored as { all: cutoffs | null, courses: { [courseCode]: cutoffs } }, where
// cutoffs is an array parallel to GRADES.
const SCALES_KEY = "gradeScales";

function isValidCutoffs(cutoffs) {
  return Array.isArray(cutoffs) &&
    cutoffs.length === GRADES.length &&
    cutoffs.every((c, i) =>
      Number.isFinite(c) && c >= 0 && c <= 100 && (i === 0 || c <= cutoffs[i - 1]));
}

function isOfficial(cutoffs) {
  return cutoffs.every((c, i) => c === OFFICIAL_CUTOFFS[i]);
}

function normalizeScales(stored) {
  const courses = {};
  Object.entries(stored?.courses || {}).forEach(([code, cutoffs]) => {
    if (isValidCutoffs(cutoffs)) courses[code] = cutoffs;
  });
  return { all: isValidCutoffs(stored?.all) ? stored.all : null, courses };
}

// A course's own cutoffs win, then the "all courses" ones, then the official.
function cutoffsFor(scales, course) {
  return scales.courses[course] || scales.all || OFFICIAL_CUTOFFS;
}

// Percentages are rounded to whole marks before grading, so a whole-number
// cutoff of 86 is reached from 85.51. A decimal cutoff is taken literally.
function minPercentage(cutoff) {
  return Number.isInteger(cutoff) && cutoff > 0 ? cutoff - 0.49 : cutoff;
}

function gradeFor(pct, cutoffs) {
  return GRADES.find((g, i) => pct >= minPercentage(cutoffs[i])) || FAIL_GRADE;
}

const DEFAULT_CREDIT = 3;
const EPS = 1e-6;

function isLabCourse(courseCode) {
  // Lab courses have L as the 2nd character (e.g. CL2001, EL2003)
  return courseCode.length > 1 && courseCode[1] === "L";
}

function num(text) {
  if (text === null || text === undefined) return null;
  const n = parseFloat(String(text).trim());
  return isNaN(n) ? null : n;
}

// In Firefox, a content script's own fetch() runs with the extension's
// principal; content.fetch() behaves like a request from the page itself.
function pageFetch(url, options) {
  /* global content */
  if (typeof content !== "undefined" && content && typeof content.fetch === "function") {
    return content.fetch(url, options);
  }
  return fetch(url, options);
}

// ---------------------------------------------------------------------------
// Scraping
// ---------------------------------------------------------------------------

// Heading text without the badge this extension appends to it.
function courseHeadingText(heading) {
  const clone = heading.cloneNode(true);
  clone.querySelectorAll(".live-gpa-badge").forEach(el => el.remove());
  return clone.textContent.trim();
}

function isGrandTotalTable(table) {
  return !!table.closest('[id$="Grand_Total_Marks"]');
}

/**
 * Parses one assessment section table (Assignment, Quiz, Sessional-I, ...).
 * Returns { obtained, total, classAvg } in weightage units, or null if
 * nothing in the section is graded yet.
 *
 * The Total row may live in <tbody> or <tfoot> (CL lab tables use tfoot).
 */
function parseSection(table) {
  const rows = Array.from(table.querySelectorAll("tr.calculationrow"));
  if (rows.length === 0) return null;

  const totalRow = table.querySelector('tr[class*="totalColumn_"]');
  const sectionWeight = num(totalRow?.querySelector(".totalColweightage")?.textContent);
  const sectionObtained = num(totalRow?.querySelector(".totalColObtMarks")?.textContent);

  let allRowsWeight = 0;
  let hasUngraded = false;
  const graded = [];

  rows.forEach(row => {
    const weight = num(row.querySelector(".weightage")?.textContent);
    const outOf = num(row.querySelector(".GrandTotal")?.textContent);
    const obtText = (row.querySelector(".ObtMarks")?.textContent || "").trim();
    const obtained = num(obtText);
    const avg = num(row.querySelector(".AverageMarks")?.textContent);

    if (weight !== null) allRowsWeight += weight;

    if (obtained === null || weight === null || !outOf) {
      if (obtText === "-" || obtText === "") hasUngraded = true;
      return;
    }

    graded.push({
      weight,
      pct: obtained / outOf,
      avgPct: avg !== null ? avg / outOf : null
    });
  });

  if (graded.length === 0) return null;

  let obtained;
  let total;
  let used = graded;

  if (!hasUngraded && sectionWeight !== null && sectionObtained !== null) {
    // Everything is graded: trust the portal's Total row (it already
    // applies best-N / drop-lowest rules).
    obtained = sectionObtained;
    total = sectionWeight;
  } else {
    // Partially graded. If the section uses best-N (sum of row weights
    // exceeds the section weight), only keep the best rows that fit.
    if (sectionWeight !== null && allRowsWeight > sectionWeight + EPS) {
      const sorted = [...graded].sort((a, b) => b.pct - a.pct);
      used = [];
      let acc = 0;
      sorted.forEach(r => {
        if (acc + r.weight <= sectionWeight + EPS) {
          used.push(r);
          acc += r.weight;
        }
      });
    }
    obtained = used.reduce((s, r) => s + r.pct * r.weight, 0);
    total = used.reduce((s, r) => s + r.weight, 0);
  }

  // Class average over the same graded items, scaled to the section's
  // counted weight when best-N drops some of them.
  let classAvg = null;
  const withAvg = graded.filter(r => r.avgPct !== null);
  if (withAvg.length > 0) {
    const avgWeight = withAvg.reduce((s, r) => s + r.weight, 0);
    const avgSum = withAvg.reduce((s, r) => s + r.avgPct * r.weight, 0);
    classAvg = avgWeight > total + EPS && avgWeight > 0
      ? avgSum * (total / avgWeight)
      : avgSum;
  }

  return { obtained, total, classAvg, totalRow };
}

function scrapeMarks() {
  const results = {};

  document.querySelectorAll(".tab-content > .tab-pane").forEach(tab => {
    const courseCode = (tab.id || "").trim();
    if (!courseCode) return;

    const heading = tab.querySelector("h5");
    const fullName = heading ? courseHeadingText(heading) : courseCode;

    const course = {
      course: courseCode,
      fullName,
      obtained: 0,
      total: 0,
      classAvg: 0,
      classAvgTotal: 0,
      sections: []
    };

    tab.querySelectorAll("table.sum_table").forEach(table => {
      if (isGrandTotalTable(table)) return;
      const section = parseSection(table);
      if (!section) return;

      course.obtained += section.obtained;
      course.total += section.total;
      if (section.classAvg !== null) {
        course.classAvg += section.classAvg;
        course.classAvgTotal += section.total;
      }
      course.sections.push(section);
    });

    results[courseCode] = course;
  });

  return results;
}

// ---------------------------------------------------------------------------
// GPA
// ---------------------------------------------------------------------------

function calculateGPA(marksData, creditsMap, nonCreditCourses, scales) {
  const courseResults = [];
  let totalWeightedGPA = 0;
  let totalCredits = 0;
  const nonCreditSet = new Set(nonCreditCourses || []);

  for (const [course, data] of Object.entries(marksData)) {
    const credits = creditsMap[course] ?? (isLabCourse(course) ? 1 : DEFAULT_CREDIT);
    const isNonCredit = nonCreditSet.has(course);

    if (data.total <= 0) {
      courseResults.push({ course, fullName: data.fullName, credits, nonCredit: isNonCredit, noMarks: true });
      continue;
    }

    const percentage = (data.obtained / data.total) * 100;
    const cutoffs = cutoffsFor(scales, course);
    const grade = gradeFor(percentage, cutoffs);
    const classAvgPct = data.classAvgTotal > 0
      ? (data.classAvg / data.classAvgTotal) * 100
      : null;

    courseResults.push({
      course,
      fullName: data.fullName,
      obtained: data.obtained.toFixed(2),
      total: data.total.toFixed(2),
      percentage: percentage.toFixed(2),
      classAvg: data.classAvgTotal > 0 ? data.classAvg.toFixed(2) : null,
      classAvgPct: classAvgPct !== null ? classAvgPct.toFixed(2) : null,
      gpa: grade.gpa.toFixed(2),
      letter: grade.letter,
      customScale: !isOfficial(cutoffs),
      credits,
      nonCredit: isNonCredit
    });

    // Non-credit courses (e.g. Pass/Fail) never count toward semester GPA.
    if (!isNonCredit && credits > 0) {
      totalWeightedGPA += grade.gpa * credits;
      totalCredits += credits;
    }
  }

  const semesterGPA = totalCredits > 0 ? (totalWeightedGPA / totalCredits).toFixed(2) : "N/A";
  return { courseResults, semesterGPA, totalCredits };
}

// ---------------------------------------------------------------------------
// Floating widget
// ---------------------------------------------------------------------------

const WIDGET_STATE_KEY = "gpaWidgetUI";
const DEFAULT_WIDGET_STATE = { left: null, top: null, collapsed: false, closed: false };

function saveWidgetState(partial) {
  chrome.storage.local.get([WIDGET_STATE_KEY], (storage) => {
    const merged = { ...DEFAULT_WIDGET_STATE, ...(storage[WIDGET_STATE_KEY] || {}), ...partial };
    chrome.storage.local.set({ [WIDGET_STATE_KEY]: merged });
  });
}

function showReopenChip() {
  if (document.getElementById("gpa-reopen-chip")) return;

  const chip = document.createElement("button");
  chip.id = "gpa-reopen-chip";
  chip.type = "button";
  chip.title = "Show Live GPA";
  chip.textContent = "📊";
  document.body.appendChild(chip);

  chip.addEventListener("click", () => {
    chip.remove();
    saveWidgetState({ closed: false });
    const widget = document.getElementById("gpa-extension-widget");
    if (widget) {
      widget.style.display = "";
      clampWidgetIntoView(widget);
    }
  });
}

function clampWidgetIntoView(widget) {
  if (!widget.style.left || widget.style.left === "auto") return;
  const maxLeft = Math.max(0, window.innerWidth - widget.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - widget.offsetHeight);
  const left = Math.min(Math.max(0, parseInt(widget.style.left, 10) || 0), maxLeft);
  const top = Math.min(Math.max(0, parseInt(widget.style.top, 10) || 0), maxTop);
  widget.style.left = `${left}px`;
  widget.style.top = `${top}px`;
}

function gradeClass(gpa) {
  const g = parseFloat(gpa);
  if (g >= 3.67) return "gpa-good";
  if (g >= 2.67) return "gpa-ok";
  if (g >= 1.67) return "gpa-warn";
  return "gpa-bad";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildCourseRow(c) {
  const courseDiv = el("div", c.noMarks ? "gpa-course gpa-course-empty" : "gpa-course");

  const nameDiv = el("div", "gpa-course-name", c.fullName || c.course);
  if (c.nonCredit) {
    nameDiv.appendChild(document.createTextNode(" "));
    nameDiv.appendChild(el("span", "gpa-noncredit-tag", "Non-Credit"));
  }
  courseDiv.appendChild(nameDiv);

  if (c.noMarks) {
    courseDiv.appendChild(el("div", "gpa-course-stats gpa-course-stats-empty", "No marks yet"));
    return courseDiv;
  }

  const stats = el("div", "gpa-course-stats");
  stats.appendChild(document.createTextNode(`${c.obtained}/${c.total} · ${c.percentage}% · `));
  stats.appendChild(el("span", `gpa-grade ${gradeClass(c.gpa)}`, `${c.letter} (${c.gpa})`));
  courseDiv.appendChild(stats);

  const bar = el("div", "gpa-bar");
  const fill = el("div", `gpa-bar-fill ${gradeClass(c.gpa)}`);
  fill.style.width = `${Math.min(100, Math.max(0, parseFloat(c.percentage)))}%`;
  bar.appendChild(fill);
  if (c.classAvgPct !== null) {
    const marker = el("div", "gpa-bar-avg");
    marker.style.left = `${Math.min(100, Math.max(0, parseFloat(c.classAvgPct)))}%`;
    marker.title = `Class average: ${c.classAvgPct}%`;
    bar.appendChild(marker);
  }
  courseDiv.appendChild(bar);

  const meta = [];
  if (c.classAvgPct !== null) {
    const diff = parseFloat(c.percentage) - parseFloat(c.classAvgPct);
    meta.push(`Class avg ${c.classAvgPct}% (${diff >= 0 ? "+" : ""}${diff.toFixed(1)})`);
  }
  meta.push(`${c.credits} cr`);
  if (c.customScale) meta.push("custom cutoffs");
  courseDiv.appendChild(el("div", "gpa-course-meta", meta.join(" · ")));

  return courseDiv;
}

function renderWidget(data, widgetState) {
  const state = { ...DEFAULT_WIDGET_STATE, ...(widgetState || {}) };

  let widget = document.getElementById("gpa-extension-widget");
  const isNew = !widget;
  if (isNew) {
    widget = el("div");
    widget.id = "gpa-extension-widget";
    document.body.appendChild(widget);
  }
  widget.textContent = "";

  const header = el("div", "gpa-header");
  header.appendChild(el("span", "", "📊 Live GPA"));

  const actions = el("div", "gpa-header-actions");
  const scaleBtn = el("button", "", "⚙");
  scaleBtn.type = "button";
  scaleBtn.id = "gpa-scale-btn";
  scaleBtn.title = "Grade cutoffs (absolute / relative grading)";
  actions.appendChild(scaleBtn);

  const minBtn = el("button", "", state.collapsed ? "▢" : "–");
  minBtn.type = "button";
  minBtn.id = "gpa-min-btn";
  minBtn.title = state.collapsed ? "Expand" : "Minimize";
  actions.appendChild(minBtn);

  const closeBtn = el("button", "", "✕");
  closeBtn.type = "button";
  closeBtn.id = "gpa-close-btn";
  closeBtn.title = "Close";
  actions.appendChild(closeBtn);

  header.appendChild(actions);
  widget.appendChild(header);

  const body = el("div", "gpa-body");
  if (state.collapsed) body.style.display = "none";

  if (data.courseResults.length === 0) {
    body.appendChild(el("p", "gpa-empty", "No marks found yet."));
  } else {
    data.courseResults.forEach(c => body.appendChild(buildCourseRow(c)));

    const semesterDiv = el("div", "gpa-semester");
    semesterDiv.appendChild(document.createTextNode("Semester GPA: "));
    semesterDiv.appendChild(el("strong", "", data.semesterGPA));
    body.appendChild(semesterDiv);

    body.appendChild(el("div", "gpa-footnote", "Projection from marks uploaded so far."));
  }

  widget.appendChild(body);

  // A re-render (e.g. credit hours arriving) must not discard an open editor.
  if (scaleEditor) {
    body.style.display = "none";
    widget.appendChild(scaleEditor);
  }

  if (isNew && state.left !== null && state.top !== null) {
    widget.style.left = `${state.left}px`;
    widget.style.top = `${state.top}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
    clampWidgetIntoView(widget);
  }

  if (state.closed) {
    widget.style.display = "none";
    showReopenChip();
  }

  closeBtn.addEventListener("click", () => {
    widget.style.display = "none";
    saveWidgetState({ closed: true });
    showReopenChip();
  });

  scaleBtn.addEventListener("click", () => {
    if (scaleEditor) {
      closeScaleEditor();
      return;
    }
    scaleEditor = buildScaleEditor();
    body.style.display = "none";
    minBtn.textContent = "–";
    minBtn.title = "Minimize";
    widget.appendChild(scaleEditor);
    clampWidgetIntoView(widget);
  });

  minBtn.addEventListener("click", () => {
    // Minimizing while editing cutoffs discards the unsaved edit.
    if (scaleEditor) {
      scaleEditor.remove();
      scaleEditor = null;
      body.style.display = "";
    }
    const nowCollapsed = body.style.display !== "none";
    body.style.display = nowCollapsed ? "none" : "";
    minBtn.textContent = nowCollapsed ? "▢" : "–";
    minBtn.title = nowCollapsed ? "Expand" : "Minimize";
    saveWidgetState({ collapsed: nowCollapsed });
  });

  if (isNew) initWidgetDrag(widget);
}

// ---------------------------------------------------------------------------
// Grade cutoff editor (opened with the widget's gear button)
// ---------------------------------------------------------------------------

let scaleEditor = null; // the open editor's element, if any
let lastInputs = null;  // what the last run() calculated from

function closeScaleEditor() {
  scaleEditor?.remove();
  scaleEditor = null;
  run();
}

function buildScaleEditor() {
  const { marks, creditsMap, nonCreditCourses, scales } = lastInputs;
  const editor = el("div", "gpa-scale-editor");

  const scope = el("select", "gpa-scale-scope");
  scope.setAttribute("aria-label", "Courses these cutoffs apply to");
  const addOption = (value, label) => {
    const option = el("option", "", label);
    option.value = value;
    scope.appendChild(option);
  };
  addOption("", "All courses");
  Object.keys(marks).forEach(code =>
    addOption(code, scales.courses[code] ? `${code} (own cutoffs)` : `${code} only`));

  const linkLabel = el("label", "gpa-scale-link");
  const link = el("input");
  link.type = "checkbox";
  link.checked = true;
  linkLabel.appendChild(link);
  linkLabel.appendChild(document.createTextNode(" Move all grades together"));

  const grid = el("div", "gpa-scale-grid");
  const inputs = GRADES.map((g, i) => {
    const label = el("label", "gpa-scale-item");
    label.appendChild(el("span", "gpa-scale-letter", g.letter));
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.max = "100";
    input.step = "any";
    input.addEventListener("change", () => onEdit(i));
    label.appendChild(input);
    grid.appendChild(label);
    return input;
  });

  const preview = el("div", "gpa-scale-preview");
  const error = el("div", "gpa-scale-error");
  error.setAttribute("role", "alert");

  const buttons = el("div", "gpa-scale-buttons");
  const button = (text, className, onClick) => {
    const b = el("button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    buttons.appendChild(b);
    return b;
  };
  const saveBtn = button("Save", "gpa-scale-save", save);
  const resetBtn = button("", "", reset);
  button("Cancel", "", closeScaleEditor);

  // Unclamped, so shifting far up and back down keeps the original spacing.
  let draft = [];
  const clamp = v => Math.min(100, Math.max(0, Math.round(v * 100) / 100));

  function load() {
    draft = [...cutoffsFor(scales, scope.value)];
    resetBtn.textContent = scope.value && scales.all ? "Use all-courses cutoffs" : "Reset to official";
    refresh();
  }

  function refresh() {
    inputs.forEach((input, i) => { input.value = Number.isFinite(draft[i]) ? clamp(draft[i]) : ""; });

    const cutoffs = draft.map(clamp);
    const bad = cutoffs.findIndex((c, i) => !Number.isFinite(c) || (i > 0 && c > cutoffs[i - 1]));
    inputs.forEach((input, i) => input.classList.toggle("gpa-scale-invalid", i === bad));
    saveBtn.disabled = bad !== -1;
    preview.textContent = "";
    error.textContent = "";
    if (bad !== -1) {
      error.textContent = Number.isFinite(cutoffs[bad])
        ? `${GRADES[bad].letter} can't be higher than ${GRADES[bad - 1].letter}.`
        : `Enter a cutoff for ${GRADES[bad].letter}.`;
      return;
    }

    const calc = s => calculateGPA(marks, creditsMap, nonCreditCourses, s);
    const before = calc(scales);
    const after = calc(withCutoffs(cutoffs));
    const parts = [];
    const find = r => r.courseResults.find(c => c.course === scope.value && !c.noMarks);
    if (find(after)) {
      parts.push(`${scope.value} ${find(after).percentage}%: ${find(before).letter} → ${find(after).letter}`);
    }
    parts.push(`SGPA: ${before.semesterGPA} → ${after.semesterGPA}`);
    preview.textContent = parts.join(" · ");
  }

  function onEdit(i) {
    const value = inputs[i].value.trim() === "" ? NaN : clamp(Number(inputs[i].value));
    if (link.checked && Number.isFinite(value) && Number.isFinite(draft[i])) {
      const delta = value - clamp(draft[i]);
      draft = draft.map(d => d + delta);
    }
    draft[i] = value;
    refresh();
  }

  // The saved scales with this scope's cutoffs replaced (null removes them).
  function withCutoffs(cutoffs) {
    if (!scope.value) {
      return { ...scales, all: cutoffs && !isOfficial(cutoffs) ? cutoffs : null };
    }
    const courses = { ...scales.courses };
    if (cutoffs) courses[scope.value] = cutoffs;
    else delete courses[scope.value];
    return { ...scales, courses };
  }

  function store(newScales) {
    chrome.storage.local.set({ [SCALES_KEY]: newScales }, closeScaleEditor);
  }

  function save() {
    const cutoffs = draft.map(clamp);
    if (isValidCutoffs(cutoffs)) store(withCutoffs(cutoffs));
  }

  function reset() {
    store(withCutoffs(null));
  }

  scope.addEventListener("change", load);

  editor.appendChild(el("div", "gpa-scale-title", "Grade cutoffs (minimum %)"));
  editor.appendChild(scope);
  editor.appendChild(linkLabel);
  editor.appendChild(grid);
  editor.appendChild(preview);
  editor.appendChild(error);
  editor.appendChild(buttons);
  load();
  return editor;
}

// Drag listeners are attached once to the widget (delegated to whatever
// header is currently inside it), so re-rendering never loses dragging.
function initWidgetDrag(widget) {
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  widget.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (!e.target.closest(".gpa-header")) return;
    if (e.target.closest("button")) return;

    isDragging = true;
    const rect = widget.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;

    // Pin current position with left/top before clearing right/bottom.
    widget.style.left = `${rect.left}px`;
    widget.style.top = `${rect.top}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";

    document.body.style.userSelect = "none";
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const maxLeft = Math.max(0, window.innerWidth - widget.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - widget.offsetHeight);
    widget.style.left = `${Math.min(Math.max(0, e.clientX - offsetX), maxLeft)}px`;
    widget.style.top = `${Math.min(Math.max(0, e.clientY - offsetY), maxTop)}px`;
  });

  document.addEventListener("mouseup", () => {
    if (!isDragging) return;
    isDragging = false;
    document.body.style.userSelect = "";
    saveWidgetState({
      left: parseInt(widget.style.left, 10),
      top: parseInt(widget.style.top, 10)
    });
  });

  window.addEventListener("resize", () => clampWidgetIntoView(widget));
}

// ---------------------------------------------------------------------------
// In-page injections
// ---------------------------------------------------------------------------

// FAST shows a per-assessment Average but leaves each section's Total-row
// average blank. Fill it in (only where the portal left it empty).
function injectSectionAverages() {
  document.querySelectorAll(".tab-content > .tab-pane table.sum_table").forEach(table => {
    if (isGrandTotalTable(table)) return;
    const section = parseSection(table);
    if (!section || section.classAvg === null || !section.totalRow) return;

    const avgCell = section.totalRow.querySelector(".totalColAverageMarks");
    if (!avgCell) return;

    const existing = avgCell.textContent.trim();
    if (existing && existing !== "-" && !avgCell.dataset.fixTheFlex) return;

    avgCell.textContent = section.classAvg.toFixed(2);
    avgCell.dataset.fixTheFlex = "true";
  });
}

function injectCourseBadges(data) {
  data.courseResults.forEach(c => {
    const tab = document.getElementById(c.course);
    const heading = tab?.querySelector("h5");
    if (!heading) return;

    let badge = heading.querySelector(".live-gpa-badge");
    if (!badge) {
      badge = el("span", "live-gpa-badge");
      heading.appendChild(badge);
    }

    badge.textContent = "";
    badge.appendChild(document.createTextNode(" — "));
    const pill = el("strong", c.noMarks ? "live-gpa-pill live-gpa-pill-empty" : `live-gpa-pill ${gradeClass(c.gpa)}`);
    pill.textContent = c.noMarks
      ? `${c.course} · No marks yet`
      : `${c.course} · ${c.percentage}% · ${c.letter} · GPA: ${c.gpa}`;
    badge.appendChild(pill);
  });
}

function injectSgpaBanner(data) {
  let banner = document.getElementById("live-sgpa-banner");
  if (!banner) {
    banner = el("div");
    banner.id = "live-sgpa-banner";
    const tabContent = document.querySelector(".tab-content");
    if (tabContent && tabContent.parentNode) {
      tabContent.parentNode.insertBefore(banner, tabContent);
    } else {
      document.body.prepend(banner);
    }
  }

  banner.textContent = "";
  const box = el("div", "live-sgpa-box");
  box.appendChild(el("h4", "", "📊 Live Semester Projection"));

  const right = el("div", "live-sgpa-right");
  right.appendChild(el("div", "live-sgpa-value", `SGPA: ${data.semesterGPA}`));
  if (data.totalCredits > 0) {
    right.appendChild(el("div", "live-sgpa-sub", `${data.totalCredits} credit hours counted`));
  }
  box.appendChild(right);
  banner.appendChild(box);
}

function fetchClassStats(numericId, semId) {
  return pageFetch(new URL("/Student/GetClassAvg", location.href).href, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest"
    },
    body: `CourseId=${encodeURIComponent(numericId)}&SemID=${encodeURIComponent(semId)}`
  })
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    })
    .then(text => {
      if (!text || !text.trim()) return null;
      let rows;
      try {
        rows = JSON.parse(text);
      } catch (e) {
        return null; // e.g. login page after session expiry
      }
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    });
}

// Fill the (normally empty) Grand Total Marks table for each course.
function injectGrandTotals(data) {
  const semId = document.getElementById("SemId")?.value || null;

  document.querySelectorAll('div[id$="Grand_Total_Marks"] table').forEach(table => {
    const tbody = table.querySelector("tbody");
    const tfoot = table.querySelector("tfoot");
    if (!tbody) return;
    if (tfoot && tfoot.querySelector("tr td")) return; // official data present

    // Only fill a tbody that is empty or that we filled ourselves.
    const ours = tbody.querySelector("tr[data-fix-the-flex]");
    if (!ours && tbody.querySelectorAll("tr").length > 0) return;

    const container = table.closest('div[id$="Grand_Total_Marks"]');
    const courseCode = container.id.replace(/-Grand_Total_Marks$/, "");
    const c = data.courseResults.find(r => r.course === courseCode);
    if (!c || c.noMarks) return;

    const cell = (value, bold) => {
      const td = el("td", "text-center");
      if (bold) td.appendChild(el("strong", "", value));
      else td.textContent = value;
      return td;
    };

    const row = el("tr");
    row.dataset.fixTheFlex = "true";
    const minTd = cell("-");
    const maxTd = cell("-");
    const stdTd = cell("-");
    row.appendChild(cell(c.total, true));
    row.appendChild(cell(c.obtained, true));
    row.appendChild(c.classAvg !== null ? cell(c.classAvg, true) : cell("-"));
    row.appendChild(minTd);
    row.appendChild(maxTd);
    row.appendChild(stdTd);

    if (ours) ours.replaceWith(row);
    else tbody.appendChild(row);

    // Min / Max / Std Dev come from the portal's own GetClassAvg endpoint
    // (same call its "Grand Total Marks" button makes). It returns nothing
    // until the course is fully graded, in which case the dashes stay.
    const btn = table.closest(".card")?.querySelector('[onclick*="ftn_calculateMarks"]');
    const match = btn?.getAttribute("onclick").match(/ftn_calculateMarks\(\s*'?(\d+)'?\s*\)/);
    if (!match || !semId) return;

    fetchClassStats(match[1], semId)
      .then(r => {
        if (!r) return;
        const fill = (td, value) => {
          const n = num(value);
          if (n !== null) td.textContent = n.toFixed(2);
        };
        fill(minTd, r.CLASS_MIN);
        fill(maxTd, r.CLASS_MAX);
        fill(stdTd, r.CLASS_STD);
      })
      .catch(err => console.warn(`[Fix the Flex] GetClassAvg failed for ${courseCode}:`, err));
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function run() {
  chrome.storage.local.get(["savedCourseCredits", "nonCreditCourses", SCALES_KEY, WIDGET_STATE_KEY], (storage) => {
    const creditsMap = storage.savedCourseCredits || {};
    const nonCreditCourses = storage.nonCreditCourses || [];
    const widgetState = storage[WIDGET_STATE_KEY] || DEFAULT_WIDGET_STATE;

    const scales = normalizeScales(storage[SCALES_KEY]);
    const marks = scrapeMarks();
    lastInputs = { marks, creditsMap, nonCreditCourses, scales };

    const result = calculateGPA(marks, creditsMap, nonCreditCourses, scales);

    renderWidget(result, widgetState);
    injectSectionAverages();
    injectCourseBadges(result);
    injectSgpaBanner(result);
    injectGrandTotals(result);

    const semSelect = document.getElementById("SemId");
    const semesterName = semSelect?.selectedOptions?.[0]?.textContent.trim() || null;

    chrome.storage.local.set({
      latestGPAData: { ...result, semesterName },
      lastUpdated: new Date().toISOString()
    });
  });
}

// Re-calculate when credit hours arrive from the background transcript sync
// (on a first visit they land after the initial run).
let rerunTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (!changes.savedCourseCredits && !changes.nonCreditCourses) return;
  clearTimeout(rerunTimer);
  rerunTimer = setTimeout(run, 100);
});

run();
