/* ShareX Blood landing page progressive enhancement (/blood/)
   - Reads latest release from GitHub API and matches both ShareX-<ver>-* and ShareX-Blood-<ver>-*
   - Falls back cleanly to https://github.com/ShareX/ShareX-Blood/releases/latest
   - Drives "the thread" SVG scroll indicator with one rAF-throttled listener, paused off-screen/hidden
   - Respects prefers-reduced-motion and works with zero JS or WebGL */
(function () {
  "use strict";

  var REPO = "ShareX/ShareX-Blood";
  var API_URL = "https://api.github.com/repos/" + REPO + "/releases/latest";
  var RELEASES_URL = "https://github.com/" + REPO + "/releases/latest";
  var ALLOWED_RELEASE_PAGE_PREFIX = "https://github.com/" + REPO + "/releases/";
  var ALLOWED_ASSET_PREFIX = "https://github.com/" + REPO + "/releases/download/";
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function safeUrl(url, prefix) {
    if (typeof url !== "string") return null;
    if (url.indexOf(prefix) !== 0) return null;
    if (/[\s\u0000-\u001f]/.test(url)) return null;
    return url;
  }

  // Theme toggle (Obsidian dark default, respects prefers-color-scheme: light)
  var themeBtn = document.getElementById("theme-toggle");
  var root = document.documentElement;
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("sxb-theme"); } catch (e) {}
  if (savedTheme === "dark" || savedTheme === "light") {
    root.setAttribute("data-theme", savedTheme);
  }
  function currentTheme() {
    var t = root.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  function syncThemeLabel() {
    if (!themeBtn) return;
    var next = currentTheme() === "dark" ? "Light" : "Dark";
    themeBtn.textContent = next;
    themeBtn.setAttribute("aria-label", "Switch to " + next.toLowerCase() + " theme");
  }
  syncThemeLabel();
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("sxb-theme", next); } catch (e) {}
      syncThemeLabel();
    });
  }

  // Platform and processor detection
  function detectPlatform() {
    var ua = (navigator.userAgent || "").toLowerCase();
    var uad = navigator.userAgentData;
    var plat = (uad && uad.platform ? uad.platform : navigator.platform || "").toLowerCase();
    var os = "unknown";
    if (plat.indexOf("win") >= 0 || ua.indexOf("windows") >= 0) {
      os = "windows";
    } else if (plat.indexOf("mac") >= 0 || ua.indexOf("macintosh") >= 0 || ua.indexOf("mac os x") >= 0) {
      if (ua.indexOf("iphone") === -1 && ua.indexOf("ipad") === -1) os = "macos";
    } else if (plat.indexOf("linux") >= 0 || (ua.indexOf("linux") >= 0 && ua.indexOf("android") === -1)) {
      os = "linux";
    }

    var arch = "unknown";
    if (ua.indexOf("arm64") >= 0 || ua.indexOf("aarch64") >= 0) {
      arch = "arm64";
    } else if (ua.indexOf("x86_64") >= 0 || ua.indexOf("win64") >= 0 || ua.indexOf("wow64") >= 0 || ua.indexOf("amd64") >= 0 || ua.indexOf("x64") >= 0) {
      arch = "x64";
    }

    return { os: os, arch: arch, hintsPromise: readArchHint(uad) };
  }

  function readArchHint(uad) {
    if (!uad || typeof uad.getHighEntropyValues !== "function") {
      return Promise.resolve(null);
    }
    return uad.getHighEntropyValues(["architecture"]).then(function (v) {
      var a = (v && v.architecture ? String(v.architecture) : "").toLowerCase();
      if (a === "arm" || a === "arm64") return "arm64";
      if (a === "x86") return "x64";
      return null;
    }).catch(function () { return null; });
  }

  // Matches both legacy ShareX-<ver>-* and new ShareX-Blood-<ver>-* release asset names.
  function matchAsset(assets, os, arch, ext) {
    if (!Array.isArray(assets)) return null;
    var suffix = "-" + os + "-" + arch + ext;
    for (var i = 0; i < assets.length; i++) {
      var a = assets[i];
      if (!a || typeof a.name !== "string" || !safeUrl(a.browser_download_url, ALLOWED_ASSET_PREFIX)) continue;
      if ((a.name.indexOf("ShareX-Blood-") === 0 || a.name.indexOf("ShareX-") === 0) && a.name.slice(-suffix.length) === suffix) {
        return a;
      }
    }
    return null;
  }

  function fmtSize(bytes) {
    if (!bytes || typeof bytes !== "number") return "";
    return (bytes / (1024 * 1024)).toFixed(1) + " MiB";
  }

  function updateDownloads(release) {
    if (!release || !Array.isArray(release.assets)) return;
    var tag = release.tag_name || "";
    var verEl = document.getElementById("release-version");
    var dateEl = document.getElementById("release-date");
    if (verEl && tag) verEl.textContent = tag;
    if (dateEl && release.published_at) {
      dateEl.textContent = String(release.published_at).slice(0, 10);
    }

    var manifestAsset = null;
    for (var i = 0; i < release.assets.length; i++) {
      if (release.assets[i] && release.assets[i].name === "sharex-release.json") {
        manifestAsset = release.assets[i];
        break;
      }
    }
    var manLink = document.getElementById("manifest-link");
    var manUrl = manifestAsset ? safeUrl(manifestAsset.browser_download_url, ALLOWED_ASSET_PREFIX) : null;
    if (manLink && manUrl) {
      manLink.href = manUrl;
      var manLabel = manLink.querySelector("span");
      if (manLabel) manLabel.textContent = "SHA-256 manifest (sharex-release.json)";
    }

    var slots = document.querySelectorAll("[data-dl-os][data-dl-arch][data-dl-ext]");
    for (var s = 0; s < slots.length; s++) {
      var el = slots[s];
      var found = matchAsset(release.assets, el.getAttribute("data-dl-os"), el.getAttribute("data-dl-arch"), el.getAttribute("data-dl-ext"));
      if (found) {
        el.href = found.browser_download_url;
        var sizeSpan = el.getAttribute("data-size-target");
        if (sizeSpan) {
          var target = document.getElementById(sizeSpan);
          if (target) target.textContent = fmtSize(found.size);
        }
      }
    }

    var detected = detectPlatform();
    var applyHero = function (archOverride) {
      var os = detected.os;
      var arch = archOverride || detected.arch;
      var primary = document.getElementById("hero-download");
      var altWrap = document.getElementById("hero-alt-links");
      var mobileDl = document.getElementById("mobile-dl-btn");
      if (!primary) return;

      if (os === "unknown") {
        primary.href = "#downloads";
        return;
      }

      var ext = os === "windows" ? "-setup.exe" : (os === "macos" ? ".dmg" : ".tar.gz");
      var labelOs = os === "windows" ? "Windows" : (os === "macos" ? "macOS" : "Linux");

      var setLink = function (el, targetArch, text) {
        var asset = matchAsset(release.assets, os, targetArch, ext);
        if (asset) {
          el.href = asset.browser_download_url;
          el.querySelector("span").textContent = text;
          return true;
        }
        el.href = safeUrl(release.html_url, ALLOWED_RELEASE_PAGE_PREFIX) || RELEASES_URL;
        return false;
      };

      var archLabel = function (a) {
        if (os === "macos") return a === "arm64" ? "Apple Silicon" : "Intel Mac";
        return labelOs + " " + a;
      };

      if (arch === "unknown") {
        primary.href = "#downloads";
        var pSpan = primary.querySelector("span");
        if (pSpan) pSpan.textContent = "Choose " + labelOs + " download";
        if (mobileDl) {
          mobileDl.href = "#downloads";
          mobileDl.textContent = labelOs + " builds";
        }
        if (altWrap) {
          altWrap.innerHTML = "";
          var choices = os === "macos" ? ["arm64", "x64"] : ["x64", "arm64"];
          choices.forEach(function (choice) {
            var asset = matchAsset(release.assets, os, choice, ext);
            if (!asset) return;
            var a = document.createElement("a");
            a.href = asset.browser_download_url;
            a.textContent = archLabel(choice) + " (" + fmtSize(asset.size) + ")";
            altWrap.appendChild(a);
          });
        }
      } else {
        setLink(primary, arch, "Download for " + labelOs + " (" + arch + ")");
        if (mobileDl) {
          var mAsset = matchAsset(release.assets, os, arch, ext);
          if (mAsset) {
            mobileDl.href = mAsset.browser_download_url;
            mobileDl.textContent = labelOs + " (" + arch + ")";
          }
        }
        if (altWrap) {
          altWrap.innerHTML = "";
          var other = arch === "arm64" ? "x64" : "arm64";
          var otherAsset = matchAsset(release.assets, os, other, ext);
          if (otherAsset) {
            var oa = document.createElement("a");
            oa.href = otherAsset.browser_download_url;
            oa.textContent = archLabel(other) + " (" + fmtSize(otherAsset.size) + ")";
            altWrap.appendChild(oa);
          }
        }
      }
    };

    applyHero(null);
    detected.hintsPromise.then(function (hint) {
      if (hint && hint !== detected.arch) applyHero(hint);
    });
  }

  // Fetch latest release without failing the page if offline or rate-limited
  if (typeof fetch === "function") {
    fetch(API_URL, { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { if (data) updateDownloads(data); })
      .catch(function () {});
  }

  // "The thread" scroll indicator + jump navigation + drop pool
  var rail = document.querySelector(".thread-rail");
  var fillLine = document.getElementById("thread-fill");
  var trackLine = document.getElementById("thread-track");
  var dropDot = document.getElementById("thread-drop");
  var poolShape = document.getElementById("blood-pool-shape");
  var nodesWrap = document.getElementById("thread-nodes");
  var hero = document.getElementById("hero");
  var downloads = document.getElementById("downloads");
  var mobileBar = document.getElementById("mobile-dl-bar");

  var stops = [
    { id: "hero", label: "Top" },
    { id: "why", label: "Why Blood" },
    { id: "code", label: "Code" },
    { id: "tools", label: "Tools" },
    { id: "platforms", label: "Platforms" },
    { id: "downloads", label: "Downloads" }
  ];

  var nodeButtons = [];
  if (nodesWrap) {
    stops.forEach(function (stop, idx) {
      var target = document.getElementById(stop.id);
      if (!target) return;
      var btn = document.createElement("a");
      btn.href = "#" + stop.id;
      btn.className = "thread-node is-lit";
      btn.setAttribute("aria-label", "Jump to " + stop.label);
      var dot = document.createElement("span");
      dot.className = "thread-node-dot";
      var label = document.createElement("span");
      label.className = "thread-node-label";
      label.textContent = stop.label;
      btn.appendChild(dot);
      btn.appendChild(label);
      btn.dataset.stopIndex = String(idx);
      btn.dataset.stopId = stop.id;
      nodesWrap.appendChild(btn);
      nodeButtons.push(btn);
    });
  }

  function positionThreadNodes() {
    var vh = window.innerHeight || 800;
    var docH = Math.max(document.documentElement.scrollHeight - vh, 1);
    var railX = window.innerWidth <= 820 ? 12 : 32;
    if (trackLine && fillLine) {
      trackLine.setAttribute("x1", String(railX));
      trackLine.setAttribute("x2", String(railX));
      trackLine.setAttribute("y1", "0");
      trackLine.setAttribute("y2", String(vh));
      fillLine.setAttribute("x1", String(railX));
      fillLine.setAttribute("x2", String(railX));
      fillLine.setAttribute("y1", "0");
      fillLine.setAttribute("y2", String(vh));
    }
    if (dropDot) dropDot.setAttribute("cx", String(railX));

    var lastY = -999;
    nodeButtons.forEach(function (btn) {
      var target = document.getElementById(btn.dataset.stopId);
      if (!target) return;
      var rect = target.getBoundingClientRect();
      var top = rect.top + window.scrollY;
      var pct = Math.min(Math.max(top / docH, 0.04), 0.96);
      var y = Math.round(pct * vh);
      if (y - lastY < 36) y = lastY + 36;
      y = Math.min(y, vh - 24);
      btn.style.top = y + "px";
      lastY = y;
    });
  }

  var ticking = false;
  var hidden = document.hidden;
  var finePointer = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  var heroTitle = document.getElementById("hero-title");
  var codeBlock = document.querySelector(".blood-code");
  var heroBtn = document.getElementById("hero-download");
  var motionBtn = document.getElementById("motion-toggle");
  var animPaused = false;
  try { animPaused = localStorage.getItem("sxb-anim-paused") === "1"; } catch (e) {}

  function applyAnimPaused() {
    root.classList.toggle("is-anim-paused", animPaused);
    if (motionBtn) {
      motionBtn.setAttribute("aria-pressed", animPaused ? "true" : "false");
      motionBtn.textContent = animPaused ? "Play" : "Pause";
      motionBtn.setAttribute("aria-label", animPaused ? "Resume animations" : "Pause animations");
    }
    syncAnimPause(heroTitle);
    syncAnimPause(codeBlock);
    clips.forEach(syncClip);
    if (animPaused) {
      pointerActive = false;
      btnTiltTargetX = 0;
      btnTiltTargetY = 0;
      btnTiltCurX = 0;
      btnTiltCurY = 0;
      if (heroBtn) {
        heroBtn.style.setProperty("--tilt-x", "0deg");
        heroBtn.style.setProperty("--tilt-y", "0deg");
      }
      for (var pi = 0; pi < dripLetters.length; pi++) {
        dripLetters[pi].cur = BASE_DRIP;
        dripLetters[pi].target = BASE_DRIP;
        dripLetters[pi].applied = BASE_DRIP;
        dripLetters[pi].el.style.setProperty("--drip", String(BASE_DRIP));
      }
    }
  }

  // Pause CSS bleeding font loops when off-screen, tab is hidden, or user pauses animations.
  var visMap = new WeakMap();
  function syncAnimPause(el) {
    if (!el) return;
    var onScreen = visMap.has(el) ? visMap.get(el) : true;
    if (hidden || animPaused || !onScreen) {
      el.classList.add("is-paused");
    } else {
      el.classList.remove("is-paused");
    }
  }
  if (typeof IntersectionObserver === "function") {
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        visMap.set(entry.target, entry.isIntersecting);
        syncAnimPause(entry.target);
      });
    }, { rootMargin: "40px 0px" });
    if (heroTitle) obs.observe(heroTitle);
    if (codeBlock) obs.observe(codeBlock);
  }

  // Tool clips: load near the viewport, play only while visible. The poster still stays for reduced motion and no JS.
  var clips = Array.prototype.slice.call(document.querySelectorAll("video[data-src]"));
  function syncClip(v) {
    if (hidden || animPaused || reducedMotion || !visMap.get(v)) {
      v.pause();
      return;
    }
    if (!v.src) v.src = v.getAttribute("data-src");
    v.muted = true;
    var started = v.play();
    if (started && started.catch) started.catch(function () {});
  }
  if (typeof IntersectionObserver === "function" && !reducedMotion) {
    var clipObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        visMap.set(entry.target, entry.isIntersecting);
        syncClip(entry.target);
      });
    }, { threshold: 0.25 });
    clips.forEach(function (v) { clipObs.observe(v); });
  }

  // Interactive per-letter DRIP + subtle button tilt (fine pointer, motion enabled, single rAF loop)
  var dripLetters = [];
  var btnCenter = null;
  var pointerActive = false;
  var pointerDirty = false;
  var pointerX = 0;
  var pointerY = 0;
  var btnTiltTargetX = 0;
  var btnTiltTargetY = 0;
  var btnTiltCurX = 0;
  var btnTiltCurY = 0;
  var lastScrollY = -1;
  var forceScrollUpdate = true;
  var BASE_DRIP = 52;
  var DRIP_STEP = 4;

  function cachePointerRects() {
    if (dripLetters.length > 0) {
      for (var ci = 0; ci < dripLetters.length; ci++) {
        var r = dripLetters[ci].el.getBoundingClientRect();
        dripLetters[ci].cx = r.left + r.width * 0.5;
        dripLetters[ci].cy = r.top + r.height * 0.5;
      }
    }
    if (heroBtn) {
      var br = heroBtn.getBoundingClientRect();
      btnCenter = {
        cx: br.left + br.width * 0.5,
        cy: br.top + br.height * 0.5,
        w: Math.max(br.width, 1),
        h: Math.max(br.height, 1)
      };
    }
  }

  function snapDrip(val) {
    var s = Math.round(val / DRIP_STEP) * DRIP_STEP;
    if (s < BASE_DRIP) return BASE_DRIP;
    if (s > 100) return 100;
    return s;
  }

  if (finePointer && !reducedMotion && heroTitle) {
    var rawTitle = heroTitle.textContent || "";
    heroTitle.setAttribute("aria-label", rawTitle);
    heroTitle.textContent = "";
    for (var ci = 0; ci < rawTitle.length; ci++) {
      var ch = rawTitle.charAt(ci);
      if (ch === " ") {
        heroTitle.appendChild(document.createTextNode(" "));
      } else {
        var sp = document.createElement("span");
        sp.className = "drip-ch";
        sp.setAttribute("aria-hidden", "true");
        sp.textContent = ch;
        sp.style.setProperty("--drip", String(BASE_DRIP));
        heroTitle.appendChild(sp);
        dripLetters.push({ el: sp, cur: BASE_DRIP, target: BASE_DRIP, applied: BASE_DRIP, cx: 0, cy: 0 });
      }
    }
    cachePointerRects();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(cachePointerRects);
    }
  }

  function updateTargetsFromPointer() {
    if (!finePointer || reducedMotion || animPaused) return;
    if (dripLetters.length > 0) {
      for (var i = 0; i < dripLetters.length; i++) {
        var item = dripLetters[i];
        if (!pointerActive) {
          item.target = BASE_DRIP;
          continue;
        }
        var dx = pointerX - item.cx;
        var dy = pointerY - item.cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        // Resting drip sits at BASE_DRIP so letters nearest the mouse visibly surge up to 100.
        var near = Math.max(0, 1 - dist / 260);
        item.target = BASE_DRIP + near * (100 - BASE_DRIP);
      }
    }
    if (heroBtn && btnCenter) {
      if (!pointerActive) {
        btnTiltTargetX = 0;
        btnTiltTargetY = 0;
      } else {
        var bx = (pointerX - btnCenter.cx) / btnCenter.w;
        var by = (pointerY - btnCenter.cy) / btnCenter.h;
        if (Math.abs(bx) < 1.15 && Math.abs(by) < 2.2) {
          btnTiltTargetY = Math.max(-2.5, Math.min(2.5, bx * 4));
          btnTiltTargetX = Math.max(-2.5, Math.min(2.5, -by * 3.2));
        } else {
          btnTiltTargetX = 0;
          btnTiltTargetY = 0;
        }
      }
    }
  }

  function renderFrame() {
    ticking = false;
    if (hidden) return;
    var needsMore = false;
    var scrollY = window.scrollY || window.pageYOffset || 0;

    if (forceScrollUpdate || scrollY !== lastScrollY) {
      forceScrollUpdate = false;
      lastScrollY = scrollY;
      var vh = window.innerHeight || 800;
      var maxScroll = Math.max(document.documentElement.scrollHeight - vh, 1);
      var progress = Math.min(Math.max(scrollY / maxScroll, 0), 1);

      if (fillLine) {
        var len = vh;
        fillLine.style.strokeDasharray = String(len);
        fillLine.style.strokeDashoffset = reducedMotion ? "0" : String(len * (1 - progress));
      }

      if (dropDot && !reducedMotion) {
        dropDot.setAttribute("cy", String(Math.round(progress * vh)));
        if (progress > 0.02 && progress < 0.99) {
          dropDot.classList.add("is-active");
        } else {
          dropDot.classList.remove("is-active");
        }
      }

      nodeButtons.forEach(function (btn) {
        var target = document.getElementById(btn.dataset.stopId);
        if (!target) return;
        var top = target.getBoundingClientRect().top;
        if (top <= vh * 0.72 || reducedMotion) {
          btn.classList.add("is-lit");
        } else {
          btn.classList.remove("is-lit");
        }
      });

      if (poolShape && downloads) {
        var dlRect = downloads.getBoundingClientRect();
        if (reducedMotion || dlRect.top < vh * 0.9) {
          poolShape.classList.add("is-pooled");
        }
      }

      if (mobileBar && hero && downloads) {
        var heroOut = hero.getBoundingClientRect().bottom < 0;
        var dlIn = downloads.getBoundingClientRect().top < vh * 0.85;
        if (heroOut && !dlIn) {
          mobileBar.classList.add("is-visible");
        } else {
          mobileBar.classList.remove("is-visible");
        }
      }

      if (finePointer && !reducedMotion) {
        cachePointerRects();
      }
    }

    if (pointerDirty) {
      pointerDirty = false;
      updateTargetsFromPointer();
    }

    if (finePointer && !reducedMotion && !animPaused) {
      for (var i = 0; i < dripLetters.length; i++) {
        var item = dripLetters[i];
        var diff = item.target - item.cur;
        if (Math.abs(diff) > 0.8) {
          item.cur += diff * 0.25;
          needsMore = true;
        } else {
          item.cur = item.target;
        }
        var snapped = snapDrip(item.cur);
        if (snapped !== item.applied) {
          item.applied = snapped;
          item.el.style.setProperty("--drip", String(snapped));
        }
      }
      if (heroBtn) {
        var txDiff = btnTiltTargetX - btnTiltCurX;
        var tyDiff = btnTiltTargetY - btnTiltCurY;
        if (Math.abs(txDiff) > 0.05 || Math.abs(tyDiff) > 0.05) {
          btnTiltCurX += txDiff * 0.22;
          btnTiltCurY += tyDiff * 0.22;
          heroBtn.style.setProperty("--tilt-x", btnTiltCurX.toFixed(2) + "deg");
          heroBtn.style.setProperty("--tilt-y", btnTiltCurY.toFixed(2) + "deg");
          needsMore = true;
        } else if (btnTiltCurX !== btnTiltTargetX || btnTiltCurY !== btnTiltTargetY) {
          btnTiltCurX = btnTiltTargetX;
          btnTiltCurY = btnTiltTargetY;
          heroBtn.style.setProperty("--tilt-x", btnTiltCurX.toFixed(2) + "deg");
          heroBtn.style.setProperty("--tilt-y", btnTiltCurY.toFixed(2) + "deg");
        }
      }
    }

    if (needsMore) scheduleRender();
  }

  function scheduleRender() {
    if (hidden || ticking) return;
    ticking = true;
    window.requestAnimationFrame(renderFrame);
  }

  if (finePointer && !reducedMotion && hero) {
    root.classList.add("js-drag-enabled");
    hero.addEventListener("pointermove", function (e) {
      if (animPaused || e.pointerType !== "mouse") return;
      pointerActive = true;
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerDirty = true;
      scheduleRender();
    }, { passive: true });
    hero.addEventListener("pointerleave", function () {
      pointerActive = false;
      pointerDirty = true;
      scheduleRender();
    }, { passive: true });

    // ShareX-style region capture drag only on empty hero background / logo mark (never blocks text/links/buttons).
    var dragState = null;
    hero.addEventListener("pointerdown", function (e) {
      if (animPaused || e.pointerType !== "mouse" || e.button !== 0) return;
      var t = e.target;
      var allowDrag = (t === hero || t === hero.firstElementChild || (t && t.closest && t.closest(".hero-mark")));
      if (!allowDrag) return;
      e.preventDefault();
      var hr = hero.getBoundingClientRect();
      var box = document.createElement("div");
      box.className = "capture-rect";
      var badge = document.createElement("span");
      badge.className = "capture-badge";
      badge.textContent = "0 x 0 px";
      box.appendChild(badge);
      dragState = {
        id: e.pointerId,
        sx: e.clientX - hr.left,
        sy: e.clientY - hr.top,
        box: box,
        badge: badge,
        mounted: false
      };
      if (hero.setPointerCapture) {
        try { hero.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });

    hero.addEventListener("pointermove", function (e) {
      if (!dragState || e.pointerId !== dragState.id) return;
      var hr = hero.getBoundingClientRect();
      var cx = Math.max(0, Math.min(hr.width, e.clientX - hr.left));
      var cy = Math.max(0, Math.min(hr.height, e.clientY - hr.top));
      var w = Math.abs(cx - dragState.sx);
      var h = Math.abs(cy - dragState.sy);
      if (w < 8 && h < 8) return;
      if (!dragState.mounted) {
        hero.appendChild(dragState.box);
        dragState.mounted = true;
      }
      var left = Math.min(cx, dragState.sx);
      var top = Math.min(cy, dragState.sy);
      dragState.box.style.left = Math.round(left) + "px";
      dragState.box.style.top = Math.round(top) + "px";
      dragState.box.style.width = Math.round(w) + "px";
      dragState.box.style.height = Math.round(h) + "px";
      dragState.badge.textContent = Math.round(w) + " x " + Math.round(h) + " px";
    });

    function finishDrag() {
      if (!dragState) return;
      var box = dragState.box;
      var mounted = dragState.mounted;
      dragState = null;
      if (!mounted) return;
      var bw = box.offsetWidth;
      var count = Math.max(2, Math.min(5, Math.round(bw / 65)));
      for (var d = 0; d < count; d++) {
        var drip = document.createElement("span");
        drip.className = "capture-drip";
        var pct = ((d + 0.5) / count) * 90 + 5;
        drip.style.left = pct.toFixed(1) + "%";
        drip.style.animationDelay = (d * 55) + "ms";
        box.appendChild(drip);
      }
      box.classList.add("is-melting");
      window.setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      }, 950);
    }

    hero.addEventListener("pointerup", finishDrag);
    hero.addEventListener("pointercancel", finishDrag);
  }

  // Set exact OCR scan-line sweep distance on tool screenshots once layout is known.
  function syncScanDistances() {
    var plates = document.querySelectorAll(".plate-media");
    for (var i = 0; i < plates.length; i++) {
      plates[i].style.setProperty("--scan-dist", (plates[i].offsetHeight + 12) + "px");
    }
  }

  if (!reducedMotion && rail) {
    document.documentElement.classList.add("js-motion");
  }
  applyAnimPaused();
  if (motionBtn && !reducedMotion) {
    motionBtn.addEventListener("click", function () {
      animPaused = !animPaused;
      try { localStorage.setItem("sxb-anim-paused", animPaused ? "1" : "0"); } catch (e) {}
      applyAnimPaused();
    });
  }

  positionThreadNodes();
  syncScanDistances();
  renderFrame();

  // Keep scroll listener active even under reduced motion so the mobile download bar toggles cleanly.
  window.addEventListener("scroll", scheduleRender, { passive: true });
  window.addEventListener("resize", function () {
    positionThreadNodes();
    syncScanDistances();
    forceScrollUpdate = true;
    cachePointerRects();
    scheduleRender();
  }, { passive: true });

  document.addEventListener("visibilitychange", function () {
    hidden = document.hidden;
    syncAnimPause(heroTitle);
    syncAnimPause(codeBlock);
    clips.forEach(syncClip);
    if (!hidden) scheduleRender();
  });
})();
