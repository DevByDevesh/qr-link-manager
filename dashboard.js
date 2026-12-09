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
    setLinkType("link");
    $("waPreview").textContent = "";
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

  // ---------- QR type: Website Link / WhatsApp (number -> wa.me link) ----------
  var linkType = "link";

  function setLinkType(t) {
    linkType = t;
    var wa = t === "wa";
    $("typeLink").classList.toggle("active", !wa);
    $("typeWa").classList.toggle("active", wa);
    $("waFields").style.display = wa ? "block" : "none";
    $("fDestLabel").style.display = wa ? "none" : "block";
    $("fDest").style.display = wa ? "none" : "block";
    if (wa) buildWaLink();
  }

  function buildWaLink() {
    if (linkType !== "wa") return;
    var num = $("fWaNumber").value.replace(/\D/g, "");
    if (num.length === 10) num = "91" + num;
    if (num.length < 11) { $("waPreview").textContent = ""; $("fDest").value = ""; return; }
    var link = "https://wa.me/" + num;
    var msg = $("fWaMsg").value.trim();
    if (msg) link += "?text=" + encodeURIComponent(msg);
    $("fDest").value = link;
    $("waPreview").textContent = "Link: " + link;
  }

  function fillFromDestination(dest) {
    var m = /^https:\/\/wa\.me\/(\d+)(?:\?text=(.*))?$/.exec(dest || "");
    if (m) {
      setLinkType("wa");
      $("fWaNumber").value = m[1];
      $("fWaMsg").value = m[2] ? decodeURIComponent(m[2]) : "";
      buildWaLink();
    } else {
      setLinkType("link");
    }
  }

  $("typeLink").addEventListener("click", function () { setLinkType("link"); });
  $("typeWa").addEventListener("click", function () { setLinkType("wa"); });
  $("fWaNumber").addEventListener("input", buildWaLink);
  $("fWaMsg").addEventListener("input", buildWaLink);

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
        fillFromDestination(d.destination || "");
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

  // ---------- QR modal + custom designer ----------
  var currentQrSlug = null;
  var qrStyling = null;

  var DEFAULT_DESIGN = { color: "#14232a", style: "square", logo: "none", logoData: "", frame: "" };
  var design = JSON.parse(JSON.stringify(DEFAULT_DESIGN));
  var savedDesignJson = null;

  // Generate-first flow: Download appears only once the current design is saved.
  function refreshGenerateState() {
    var saved = savedDesignJson !== null && JSON.stringify(design) === savedDesignJson;
    var gen = $("dpSaveBtn"), dl = $("qrDownloadBtn");
    if (saved) {
      gen.textContent = "Generated ✓";
      gen.disabled = true;
      dl.style.display = "";
    } else {
      gen.textContent = "Generate";
      gen.disabled = false;
      dl.style.display = "none";
    }
  }

  // Built-in centre logos, drawn at runtime so no external image is needed.
  function builtinLogo(kind) {
    var conf = {
      star:     { bg: "#ffffff", ring: "#f5a623", glyph: "★", fg: "#f5a623" },
      whatsapp: { bg: "#25d366", ring: "#25d366", glyph: "✆", fg: "#ffffff" },
      chat:     { bg: "#12b5a5", ring: "#12b5a5", glyph: "💬", fg: "#ffffff" },
      heart:    { bg: "#ffffff", ring: "#e0245e", glyph: "♥", fg: "#e0245e" }
    }[kind];
    if (!conf) return "";
    var c = document.createElement("canvas");
    c.width = c.height = 200;
    var x = c.getContext("2d");
    x.beginPath(); x.arc(100, 100, 96, 0, Math.PI * 2);
    x.fillStyle = conf.bg; x.fill();
    x.lineWidth = 8; x.strokeStyle = conf.ring; x.stroke();
    x.fillStyle = conf.fg;
    x.font = "110px Arial, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(conf.glyph, 100, 106);
    return c.toDataURL("image/png");
  }

  function cornerType(style) {
    return style === "dots" ? "dot" : (style === "rounded" ? "extra-rounded" : "square");
  }

  function renderQr() {
    var box = $("qrBox");
    box.innerHTML = "";
    var img = "";
    if (design.logo === "upload") img = design.logoData || "";
    else if (design.logo && design.logo !== "none") img = builtinLogo(design.logo);
    qrStyling = new QRCodeStyling({
      width: 512,
      height: 512,
      type: "canvas",
      data: shortUrl(currentQrSlug),
      image: img || undefined,
      qrOptions: { errorCorrectionLevel: "H" },
      imageOptions: { crossOrigin: "anonymous", margin: 6, imageSize: 0.34, hideBackgroundDots: true },
      dotsOptions: { color: design.color, type: design.style === "square" ? "square" : design.style },
      cornersSquareOptions: { color: design.color, type: cornerType(design.style) },
      cornersDotOptions: { color: design.color, type: design.style === "dots" ? "dot" : "square" },
      backgroundOptions: { color: "#ffffff" }
    });
    qrStyling.append(box);
    var fp = $("dpFramePreview");
    if (design.frame) { fp.textContent = design.frame; fp.style.display = "block"; }
    else fp.style.display = "none";
    markDesignControls();
    refreshGenerateState();
  }

  function markDesignControls() {
    Array.prototype.forEach.call(document.querySelectorAll("#dpColors .swatch"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-color") === design.color);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#dpStyles .dp-btn"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-style") === design.style);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#dpLogos .dp-btn[data-logo]"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-logo") === design.logo);
    });
    var hasUpload = design.logo === "upload" && !!design.logoData;
    $("dpLogoActions").style.display = hasUpload ? "flex" : "none";
    if (hasUpload) $("dpLogoThumb").src = design.logoData;
    if ($("dpFrame").value !== design.frame) $("dpFrame").value = design.frame || "";
  }

  function openQr(slug, name) {
    currentQrSlug = slug;
    design = JSON.parse(JSON.stringify(DEFAULT_DESIGN));
    savedDesignJson = null;
    $("qrTitle").textContent = name || "QR Code";
    $("qrSub").textContent = shortUrl(slug);
    showError($("dpError"), "");
    $("qrModal").style.display = "flex";
    renderQr();
    linksRef.doc(slug).get().then(function (snap) {
      if (currentQrSlug !== slug || !snap.exists) return;
      var d = snap.data();
      if (d.design) {
        design = Object.assign(JSON.parse(JSON.stringify(DEFAULT_DESIGN)), d.design);
        savedDesignJson = JSON.stringify(design);
        renderQr();
      }
    }).catch(function () { /* design is optional */ });
  }

  $("dpColors").addEventListener("click", function (e) {
    var b = e.target.closest(".swatch");
    if (!b) return;
    design.color = b.getAttribute("data-color");
    $("dpCustomColor").value = design.color;
    renderQr();
  });
  $("dpCustomColor").addEventListener("input", function () {
    design.color = $("dpCustomColor").value;
    renderQr();
  });
  $("dpStyles").addEventListener("click", function (e) {
    var b = e.target.closest(".dp-btn");
    if (!b) return;
    design.style = b.getAttribute("data-style");
    renderQr();
  });
  $("dpLogos").addEventListener("click", function (e) {
    var b = e.target.closest(".dp-btn[data-logo]");
    if (!b) return;
    design.logo = b.getAttribute("data-logo");
    renderQr();
  });
  $("dpLogoFile").addEventListener("change", function () {
    var file = $("dpLogoFile").files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var imgEl = new Image();
      imgEl.onload = function () {
        var c = document.createElement("canvas");
        var size = 160;
        c.width = c.height = size;
        var x = c.getContext("2d");
        x.fillStyle = "#ffffff"; x.fillRect(0, 0, size, size);
        var scale = Math.min(size / imgEl.width, size / imgEl.height);
        var w = imgEl.width * scale, h = imgEl.height * scale;
        x.drawImage(imgEl, (size - w) / 2, (size - h) / 2, w, h);
        design.logo = "upload";
        design.logoData = c.toDataURL("image/png");
        renderQr();
      };
      imgEl.src = reader.result;
    };
    reader.readAsDataURL(file);
    $("dpLogoFile").value = "";
  });
  $("dpLogoChange").addEventListener("click", function () {
    $("dpLogoFile").click();
  });
  $("dpLogoRemove").addEventListener("click", function () {
    design.logo = "none";
    design.logoData = "";
    $("dpLogoFile").value = "";
    renderQr();
  });
  $("dpFrame").addEventListener("input", function () {
    design.frame = $("dpFrame").value.trim();
    var fp = $("dpFramePreview");
    if (design.frame) { fp.textContent = design.frame; fp.style.display = "block"; }
    else fp.style.display = "none";
  });

  $("dpSaveBtn").addEventListener("click", function () {
    if (!currentQrSlug) return;
    showError($("dpError"), "");
    $("dpSaveBtn").disabled = true;
    $("dpSaveBtn").textContent = "Generating…";
    linksRef.doc(currentQrSlug).update({ design: design })
      .then(function () {
        savedDesignJson = JSON.stringify(design);
        refreshGenerateState();
      })
      .catch(function (err) { showError($("dpError"), "Could not save design: " + err.message); refreshGenerateState(); });
  });

  $("qrCloseBtn").addEventListener("click", function () { $("qrModal").style.display = "none"; });
  $("qrModal").addEventListener("click", function (e) {
    if (e.target === $("qrModal")) $("qrModal").style.display = "none";
  });

  $("qrDownloadBtn").addEventListener("click", function () {
    var canvas = $("qrBox").querySelector("canvas");
    if (!canvas) { window.alert("QR is still rendering — try again in a second."); return; }
    // Compose a print-ready PNG: quiet-zone border + optional frame text.
    var pad = 40;
    var frameH = design.frame ? 92 : 0;
    var out = document.createElement("canvas");
    out.width = canvas.width + pad * 2;
    out.height = canvas.height + pad * 2 + frameH;
    var ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, pad, pad);
    if (design.frame) {
      ctx.fillStyle = design.color;
      ctx.font = "700 44px 'Segoe UI', Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(design.frame, out.width / 2, canvas.height + pad * 2 + 58);
    }
    var a = document.createElement("a");
    a.download = "everqr-" + (currentQrSlug || "code") + ".png";
    a.href = out.toDataURL("image/png");
    a.click();
  });
})();
