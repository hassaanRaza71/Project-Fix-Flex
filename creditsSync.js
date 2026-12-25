// Keeps savedCourseCredits fresh by fetching the Transcript page in the
// background, using the session-scoped link already in the page's sidebar.
// Normally throttled to once per day; re-syncs sooner (at most hourly) when a
// course on the current page has no stored credit hours, e.g. a new semester.

const CREDITS_SYNC_DAY_MS = 24 * 60 * 60 * 1000;
const CREDITS_SYNC_MISSING_MS = 60 * 60 * 1000;

function parseCreditsFromDoc(doc) {
  const creditsMap = {};
  const nonCreditCourses = [];

  doc.querySelectorAll("tbody tr").forEach(row => {
    const cells = row.querySelectorAll("td");
    if (cells.length < 4) return;

    const code = cells[0].textContent.trim();
    const credits = parseFloat(cells[3].textContent.trim());
    const courseType = cells[6] ? cells[6].textContent.trim() : "";

    // Course codes look like CS2001, CL2001, SS1021 ...
    if (!/^[A-Z]{2,4}\d{3,4}$/.test(code) || isNaN(credits)) return;

    creditsMap[code] = credits;
    if (/^non[\s-]?credit$/i.test(courseType) && !nonCreditCourses.includes(code)) {
      nonCreditCourses.push(code);
    }
  });

  return { creditsMap, nonCreditCourses };
}

function currentPageCourseCodes() {
  const codes = new Set();
  document.querySelectorAll(".tab-pane").forEach(pane => {
    const fromId = (pane.id || "").trim();
    if (/^[A-Z]{2,4}\d{3,4}$/.test(fromId)) {
      codes.add(fromId);
      return;
    }
    const m = (pane.querySelector("h5")?.textContent || "").trim().match(/^([A-Z]{2,4}\d{3,4})/);
    if (m) codes.add(m[1]);
  });
  return [...codes];
}

function creditsPageFetch(url) {
  /* global content */
  if (typeof content !== "undefined" && content && typeof content.fetch === "function") {
    return content.fetch(url, { credentials: "same-origin" });
  }
  return fetch(url, { credentials: "same-origin" });
}

function syncCreditsInBackground() {
  chrome.storage.local.get(["creditsLastSynced", "savedCourseCredits"], (storage) => {
    const last = storage.creditsLastSynced || 0;
    const known = storage.savedCourseCredits || {};
    const missing = currentPageCourseCodes().some(code => !(code in known));
    const age = Date.now() - last;

    if (missing ? age < CREDITS_SYNC_MISSING_MS : age < CREDITS_SYNC_DAY_MS) return;

    const link = document.querySelector('a[href*="/Student/Transcript"]');
    const href = link?.getAttribute("href");
    if (!href) return;

    creditsPageFetch(new URL(href, location.href).href)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then(html => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const { creditsMap, nonCreditCourses } = parseCreditsFromDoc(doc);

        // Record the attempt even if nothing parsed, so a session-expired
        // login page doesn't trigger a refetch on every page load.
        const update = { creditsLastSynced: Date.now() };
        if (Object.keys(creditsMap).length > 0) {
          update.savedCourseCredits = { ...known, ...creditsMap };
          update.nonCreditCourses = nonCreditCourses;
        }
        chrome.storage.local.set(update);
      })
      .catch(err => console.warn("[Fix the Flex] Credit-hour sync failed:", err));
  });
}

syncCreditsInBackground();
