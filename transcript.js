// Reads credit hours straight from the Transcript page when the student opens it.

function scrapeCredits() {
  const creditsMap = {};
  const nonCreditCourses = [];

  document.querySelectorAll("tbody tr").forEach(row => {
    const cells = row.querySelectorAll("td");
    if (cells.length < 4) return;

    const code = cells[0].textContent.trim();
    const credits = parseFloat(cells[3].textContent.trim());
    const courseType = cells[6] ? cells[6].textContent.trim() : "";

    if (!/^[A-Z]{2,4}\d{3,4}$/.test(code) || isNaN(credits)) return;

    creditsMap[code] = credits;
    if (/^non[\s-]?credit$/i.test(courseType) && !nonCreditCourses.includes(code)) {
      nonCreditCourses.push(code);
    }
  });

  if (Object.keys(creditsMap).length === 0) return;

  chrome.storage.local.get(["savedCourseCredits"], (storage) => {
    chrome.storage.local.set({
      savedCourseCredits: { ...(storage.savedCourseCredits || {}), ...creditsMap },
      nonCreditCourses,
      creditsLastSynced: Date.now()
    });
  });
}

scrapeCredits();
