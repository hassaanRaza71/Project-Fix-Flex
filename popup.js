function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

document.addEventListener("DOMContentLoaded", () => {
  chrome.storage.local.get(["latestGPAData", "lastUpdated"], (data) => {
    const container = document.getElementById("content");
    container.textContent = "";

    const result = data.latestGPAData;
    if (!result) {
      container.appendChild(el("p", "", "No data yet. Open your portal's Marks page first."));
      return;
    }

    const sgpa = el("div", "sgpa");
    sgpa.appendChild(el("div", "sgpa-label", result.semesterName || "Semester GPA"));
    sgpa.appendChild(el("div", "sgpa-value", `SGPA ${result.semesterGPA}`));
    container.appendChild(sgpa);

    (result.courseResults || []).forEach(c => {
      const row = el("div", "course-row");
      row.appendChild(el("span", "course-code", c.course));
      if (c.noMarks) {
        row.appendChild(el("span", "course-stats muted", "No marks yet"));
      } else {
        const tag = c.nonCredit ? " · NC" : "";
        row.appendChild(el("span", "course-stats", `${c.percentage}% · ${c.letter} · ${c.gpa}${tag}${c.customScale ? " *" : ""}`));
      }
      container.appendChild(row);
    });

    if ((result.courseResults || []).some(c => c.customScale)) {
      container.appendChild(el("div", "updated", "* custom grade cutoffs"));
    }

    if (data.lastUpdated) {
      const when = new Date(data.lastUpdated);
      container.appendChild(el("div", "updated", `Updated ${when.toLocaleString()}`));
    }
  });

  document.getElementById("resync").addEventListener("click", (e) => {
    chrome.storage.local.set({ creditsLastSynced: 0 }, () => {
      e.target.textContent = "Will re-sync when you reload the Marks page";
      e.target.disabled = true;
    });
  });
});
