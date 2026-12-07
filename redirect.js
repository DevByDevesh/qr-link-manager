// QR Link Manager — redirect page logic (Dev Studio)
// Opened as /r/<slug> (rewritten by vercel.json to /r.html?s=<slug>).
// Looks the slug up in Firestore, counts the scan, and forwards
// to the current destination. This lookup is what makes the
// destination changeable after the QR code has been printed.

(function () {
  "use strict";

  var msg = document.getElementById("msg");
  var sub = document.getElementById("sub");
  var spinner = document.getElementById("spinner");

  function fail(title, text) {
    spinner.style.display = "none";
    msg.textContent = title;
    sub.textContent = text;
  }

  var slug = new URLSearchParams(window.location.search).get("s");
  if (!slug) { fail("Link not found", "This short link is incomplete."); return; }

  firebase.initializeApp(firebaseConfig);
  var db = firebase.firestore();
  var ref = db.collection("links").doc(slug);

  ref.get().then(function (snap) {
    if (!snap.exists) {
      fail("Link not found", "This QR code is not active anymore.");
      return;
    }
    var d = snap.data();
    if (!d.active) {
      fail("This link is paused", "Please try again later.");
      return;
    }
    var destination = d.destination;
    if (!/^https?:\/\//i.test(destination)) {
      fail("Link not ready", "This link has no valid destination yet.");
      return;
    }
    // Count the scan, then redirect. Redirect even if counting fails.
    ref.update({ scans: firebase.firestore.FieldValue.increment(1) })
      .catch(function () { /* ignore */ })
      .finally(function () { window.location.replace(destination); });
    // Safety net: never leave the visitor stuck on this page.
    setTimeout(function () { window.location.replace(destination); }, 2500);
  }).catch(function () {
    fail("Something went wrong", "Please check your connection and scan again.");
  });
})();
