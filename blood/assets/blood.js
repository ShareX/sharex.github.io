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
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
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

  function renderFrame() {
    ticking = false;
    if (hidden) return;
    var vh = window.innerHeight || 800;
    var scrollY = window.scrollY || window.pageYOffset || 0;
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
  }

  function scheduleRender() {
    if (hidden || ticking) return;
    ticking = true;
    window.requestAnimationFrame(renderFrame);
  }

  if (!reducedMotion && rail) {
    document.documentElement.classList.add("js-motion");
  }

  positionThreadNodes();
  renderFrame();

  // Keep scroll listener active even under reduced motion so the mobile download bar toggles cleanly.
  window.addEventListener("scroll", scheduleRender, { passive: true });
  window.addEventListener("resize", function () {
    positionThreadNodes();
    scheduleRender();
  }, { passive: true });

  document.addEventListener("visibilitychange", function () {
    hidden = document.hidden;
    if (!hidden) scheduleRender();
  });
})();
