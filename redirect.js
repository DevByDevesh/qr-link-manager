// QR Link Manager — redirect page logic (Dev Studio)
// Opened as /r/<slug> (rewritten by vercel.json to /r.html?s=<slug>).
// Looks the slug up in Firestore over the REST API (no SDK, so the
// page stays near-instant), counts the scan, and forwards to the
// current destination. This lookup is what makes the destination
// changeable after the QR code has been printed.

(function () {
  "use strict";

  var msg = document.getElementById("msg");
  var sub = document.getElementById("sub");

  function fail(title, text) {
    document.getElementById("errBox").style.display = "block";
    msg.textContent = title;
    sub.textContent = text;
  }

  var slug = new URLSearchParams(window.location.search).get("s");
  if (!slug) { fail("Link not found", "This short link is incomplete."); return; }

  var base = "https://firestore.googleapis.com/v1/projects/" + firebaseConfig.projectId +
    "/databases/(default)/documents/links/" + encodeURIComponent(slug);
  var url = base + "?key=" + firebaseConfig.apiKey;

  fetch(url).then(function (res) {
    if (res.status === 404) {
      fail("Link not found", "This QR code is not active anymore.");
      return null;
    }
    if (!res.ok) throw new Error("lookup failed");
    return res.json();
  }).then(function (doc) {
    if (!doc) return;
    var f = doc.fields || {};
    if (f.active && f.active.booleanValue === false) {
      fail("This link is paused", "Please try again later.");
      return;
    }
    var destination = f.destination && f.destination.stringValue;
    if (!destination || !/^https?:\/\//i.test(destination)) {
      fail("Link not ready", "This link has no valid destination yet.");
      return;
    }
    // Count the scan in the background; never block the redirect on it.
    var scans = 0;
    if (f.scans) scans = parseInt(f.scans.integerValue || f.scans.doubleValue || "0", 10) || 0;
    fetch(base + "?key=" + firebaseConfig.apiKey + "&updateMask.fieldPaths=scans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { scans: { integerValue: String(scans + 1) } } }),
      keepalive: true
    }).catch(function () { /* ignore */ });

    window.location.replace(destination);
  }).catch(function () {
    fail("Something went wrong", "Please check your connection and scan again.");
  });
})();
