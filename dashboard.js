// QR Link Manager — dashboard logic (Dev Studio)
// Data lives in Firestore, collection "links", one document per slug:
//   { name, destination, active, scans, createdAt, ownerUid, ownerEmail }
// Privacy: every link belongs to the account that created it. The
// dashboard only ever loads the signed-in user's own links, and the
// Firestore rules enforce the same ownership on the server side.

(function () {
  "use strict";

  firebase.initializeApp(firebaseConfig);
  var auth = firebase.auth();
  var db = firebase.firestore();
  var linksRef = db.collection("links");
  var currentUser = null;

  // Links created before ownership existed belong to the site owner's
  // account; that account claims them automatically on sign-in.
  var OWNER_EMAIL = "deveshkumarlahori@gmail.com";

  var baseUrl = (typeof SITE_BASE_URL !== "undefined" && SITE_BASE_URL)
    ? SITE_BASE_URL.replace(/\/+$/, "")
    : window.location.origin;

  function shortUrl(slug) { return baseUrl + "/r/" + slug; }

  function $(id) { return document.getElementById(id); }
  function showError(el, msg) { el.textContent = msg; el.style.display = msg ? "block" : "none"; }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ---------- Auth ----------
  auth.onAuthStateChanged(function (user) {
    currentUser = user || null;
    $("loginCard").style.display = user ? "none" : "block";
    $("landing").style.display = user ? "none" : "block";
    $("app").style.display = user ? "block" : "none";
    $("userBar").style.display = user ? "flex" : "none";
    if (user) {
      $("userEmail").textContent = user.email;
      claimLegacyLinks(user);
      loadLinks(user);
    }
  });

  // One-time migration: links created before per-user ownership have no
  // ownerUid. Only the site owner's account adopts them; everyone else
  // simply never sees them.
  function claimLegacyLinks(user) {
    if (!user || user.email !== OWNER_EMAIL) return;
    linksRef.get().then(function (snap) {
      snap.forEach(function (doc) {
        if (!doc.data().ownerUid) {
          doc.ref.update({ ownerUid: user.uid, ownerEmail: user.email })
            .catch(function () { /* already migrated or rules updated */ });
        }
      });
    }).catch(function () { /* listing is owner-only once rules are live */ });
  }

  var authMode = "signin"; // or "signup"

  function setAuthMode(mode) {
    authMode = mode;
    var signup = mode === "signup";
    $("authTitle").textContent = signup ? "Create your account" : "Sign in to manage your links";
    $("loginBtn").textContent = signup ? "Create account" : "Sign in";
    $("loginPassword").setAttribute("autocomplete", signup ? "new-password" : "current-password");
    $("authSwitchText").innerHTML = signup
      ? 'Already have an account? <a href="#" id="authSwitchLink">Sign in</a>'
      : 'New here? <a href="#" id="authSwitchLink">Create an account</a>';
    bindAuthSwitch();
    showError($("loginError"), "");
  }

  function bindAuthSwitch() {
    $("authSwitchLink").addEventListener("click", function (e) {
      e.preventDefault();
      setAuthMode(authMode === "signin" ? "signup" : "signin");
    });
  }
  bindAuthSwitch();

  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    showError($("loginError"), "");
    $("loginBtn").disabled = true;
    var email = $("loginEmail").value.trim();
    var password = $("loginPassword").value;
    var action = authMode === "signup"
      ? auth.createUserWithEmailAndPassword(email, password)
      : auth.signInWithEmailAndPassword(email, password);
    action
      .catch(function (err) {
        showError($("loginError"), (authMode === "signup" ? "Sign-up failed: " : "Sign-in failed: ") + err.message);
      })
      .finally(function () { $("loginBtn").disabled = false; });
  });

  $("googleBtn").addEventListener("click", function () {
    showError($("loginError"), "");
    var provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(function (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/cancelled-popup-request") {
        auth.signInWithRedirect(provider);
        return;
      }
      showError($("loginError"), "Google sign-in failed: " + err.message);
    });
  });

  $("logoutBtn").addEventListener("click", function () { auth.signOut(); });

  // ---------- Create / edit ----------
  var editingSlug = null;

  function randomSlug() {
    var chars = "abcdefghjkmnpqrstuvwxyz23456789", out = "";
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }

  function resetForm() {
    editingSlug = null;
    $("linkForm").reset();
    $("fSlug").disabled = false;
    $("formTitle").textContent = "Create a new QR link";
    $("saveBtn").textContent = "Create link";
    $("cancelEditBtn").style.display = "none";
    showError($("formError"), "");
  }

  $("cancelEditBtn").addEventListener("click", resetForm);

  $("linkForm").addEventListener("submit", function (e) {
    e.preventDefault();
    showError($("formError"), "");
    var name = $("fName").value.trim();
    var dest = $("fDest").value.trim();
    if (!/^https?:\/\//i.test(dest)) {
      showError($("formError"), "Destination must start with http:// or https://");
      return;
    }
    $("saveBtn").disabled = true;

    if (editingSlug) {
      linksRef.doc(editingSlug).update({ name: name, destination: dest })
        .then(resetForm)
        .catch(function (err) { showError($("formError"), "Could not save: " + err.message); })
        .finally(function () { $("saveBtn").disabled = false; });
      return;
    }

    var slug = $("fSlug").value.trim().toLowerCase() || randomSlug();
    linksRef.doc(slug).get().then(function (snap) {
      if (snap.exists) throw new Error("The short link name '" + slug + "' is already in use. Pick another one.");
      return linksRef.doc(slug).set({
        name: name,
        destination: dest,
        active: true,
        scans: 0,
        ownerUid: currentUser ? currentUser.uid : "",
        ownerEmail: currentUser ? currentUser.email : "",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }).then(function () {
      resetForm();
      openQr(slug, name);
    }).catch(function (err) {
      showError($("formError"), "Could not create: " + err.message);
    }).finally(function () { $("saveBtn").disabled = false; });
  });

  // ---------- List (only the signed-in user's own links) ----------
  function loadLinks(user) {
    linksRef.where("ownerUid", "==", user.uid).onSnapshot(function (snap) {
      var docs = [];
      snap.forEach(function (doc) { docs.push(doc); });
      docs.sort(function (a, b) {
        var da = a.data().createdAt, db2 = b.data().createdAt;
        var ta = da && da.toMillis ? da.toMillis() : 0;
        var tb = db2 && db2.toMillis ? db2.toMillis() : 0;
        return tb - ta;
      });
      var wrap = $("linksWrap");
      if (!docs.length) {
        wrap.innerHTML = '<p class="empty">No links yet. Create your first QR link above.</p>';
        return;
      }
      var rows = "";
      docs.forEach(function (doc) {
        var d = doc.data(), slug = doc.id;
        rows += "<tr>" +
          "<td><strong>" + esc(d.name) + "</strong><br>" +
            '<span class="shortlink">' + esc(shortUrl(slug)) + "</span></td>" +
          '<td><span class="dest">' + esc(d.destination) + "</span></td>" +
          "<td>" + (d.active
              ? '<span class="badge badge-on">Active</span>'
              : '<span class="badge badge-off">Paused</span>') + "</td>" +
          "<td>" + (d.scans || 0) + "</td>" +
          '<td><div class="actions">' +
            '<button class="btn-accent" data-act="qr" data-slug="' + esc(slug) + '" data-name="' + esc(d.name) + '">QR Code</button>' +
            '<button class="btn-ghost" data-act="edit" data-slug="' + esc(slug) + '">Edit</button>' +
            '<button class="btn-ghost" data-act="toggle" data-slug="' + esc(slug) + '" data-active="' + (d.active ? "1" : "0") + '">' + (d.active ? "Pause" : "Resume") + "</button>" +
            '<button class="btn-danger" data-act="del" data-slug="' + esc(slug) + '" data-name="' + esc(d.name) + '">Delete</button>' +
          "</div></td></tr>";
      });
      wrap.innerHTML = "<table><thead><tr><th>Name / Short link</th><th>Destination</th><th>Status</th><th>Scans</th><th>Actions</th></tr></thead><tbody>" + rows + "</tbody></table>";
    }, function (err) {
      $("linksWrap").innerHTML = '<p class="empty">Could not load links: ' + esc(err.message) + "</p>";
    });
  }

  $("linksWrap").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var slug = btn.getAttribute("data-slug");
    var act = btn.getAttribute("data-act");

    if (act === "qr") openQr(slug, btn.getAttribute("data-name"));

    if (act === "edit") {
      linksRef.doc(slug).get().then(function (snap) {
        if (!snap.exists) return;
        var d = snap.data();
        editingSlug = slug;
        $("fName").value = d.name || "";
        $("fDest").value = d.destination || "";
        $("fSlug").value = slug;
        $("fSlug").disabled = true;
        $("formTitle").textContent = "Edit link — " + slug;
        $("saveBtn").textContent = "Save changes";
        $("cancelEditBtn").style.display = "inline-block";
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    if (act === "toggle") {
      var nowActive = btn.getAttribute("data-active") === "1";
      linksRef.doc(slug).update({ active: !nowActive });
    }

    if (act === "del") {
      if (window.confirm("Delete '" + btn.getAttribute("data-name") + "'? Printed QR codes with this link will stop working.")) {
        linksRef.doc(slug).delete();
        if (editingSlug === slug) resetForm();
      }
    }
  });

  // ---------- QR modal + PNG download ----------
  var currentQrSlug = null;

  function openQr(slug, name) {
    currentQrSlug = slug;
    $("qrTitle").textContent = name || "QR Code";
    $("qrSub").textContent = shortUrl(slug);
    var box = $("qrBox");
    box.innerHTML = "";
    new QRCode(box, {
      text: shortUrl(slug),
      width: 512,
      height: 512,
      correctLevel: QRCode.CorrectLevel.M
    });
    $("qrModal").style.display = "flex";
  }

  $("qrCloseBtn").addEventListener("click", function () { $("qrModal").style.display = "none"; });
  $("qrModal").addEventListener("click", function (e) {
    if (e.target === $("qrModal")) $("qrModal").style.display = "none";
  });

  $("qrDownloadBtn").addEventListener("click", function () {
    var canvas = $("qrBox").querySelector("canvas");
    if (!canvas) { window.alert("QR is still rendering — try again in a second."); return; }
    // Add a white quiet-zone border so the PNG is print-ready.
    var pad = 32;
    var out = document.createElement("canvas");
    out.width = canvas.width + pad * 2;
    out.height = canvas.height + pad * 2;
    var ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, pad, pad);
    var a = document.createElement("a");
    a.download = "qr-" + (currentQrSlug || "code") + ".png";
    a.href = out.toDataURL("image/png");
    a.click();
  });
})();
