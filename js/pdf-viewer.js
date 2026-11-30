(function () {
  var root = document.documentElement.getAttribute("data-root") || "./";
  var MIN_ZOOM = 0.4;
  var MAX_ZOOM = 4;
  var state = {
    open: false,
    pushed: false,
    url: "",
    title: "",
    kind: "pdf",
    zoom: 1,
    pdf: null,
    pdfTask: null,
    renderGen: 0,
    observer: null,
    lastFocus: null,
    pageCount: 0,
    currentPage: 1,
    resizeTimer: 0,
    zoomTimer: 0
  };

  function isPdf(href) {
    return /\.pdf(?:$|[?#])/i.test(href || "");
  }

  function isImage(href) {
    return /\.(png|jpe?g|gif|webp)(?:$|[?#])/i.test(href || "");
  }

  function filesFallbackUrl(url) {
    try {
      var u = new URL(url, window.location.href);
      var path = u.pathname || "";
      var idx = path.indexOf("/files/");
      if (idx === -1) return "";
      var rel = path.slice(idx + 1);
      if (rel.indexOf("files/carolcorp/county/") !== 0 && rel.indexOf("files/uwm/") !== 0) return "";
      return "https://raw.githubusercontent.com/askgenieai/facts-matter/main/" + rel.split("/").map(encodeURIComponent).join("/");
    } catch (err) {
      return "";
    }
  }

  function fetchFile(url) {
    return fetch(url, { mode: "cors", credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("missing");
      var ct = (r.headers.get("content-type") || "").toLowerCase();
      if (ct.indexOf("text/html") !== -1) throw new Error("html");
      return r;
    });
  }

  function clamp(n, a, b) {
    return Math.min(b, Math.max(a, n));
  }

  function fileName(url) {
    try {
      var u = new URL(url, window.location.href);
      var p = decodeURIComponent(u.pathname.split("/").pop() || "");
      return p || "document";
    } catch (err) {
      return "document";
    }
  }

  function kindFromHref(href, attr) {
    if (attr === "pdf" || attr === "image") return attr;
    if (isPdf(href)) return "pdf";
    if (isImage(href)) return "image";
    return "";
  }

  function titleFromAnchor(a) {
    var li = a.closest("li");
    if (li) {
      var strong = li.querySelector("strong, .fm-kills-title");
      if (strong && strong.textContent.trim()) return strong.textContent.trim();
    }
    var text = (a.getAttribute("aria-label") || a.textContent || "").trim();
    if (text && text.toLowerCase() !== "open" && text.toLowerCase() !== "download") return text;
    return fileName(a.href);
  }

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(text) {
    var el = $("pdfv-status");
    if (el) el.textContent = text || "";
  }

  function ensureDom() {
    var el = $("pdf-viewer");
    if (el) return el;
    el = document.createElement("div");
    el.id = "pdf-viewer";
    el.className = "pdfv";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "pdfv-title");
    el.innerHTML =
      '<div class="pdfv-bar">' +
      '<button type="button" class="pdfv-btn" id="pdfv-back">Back</button>' +
      '<p class="pdfv-title" id="pdfv-title">Document</p>' +
      '<p class="pdfv-status" id="pdfv-status" aria-live="polite"></p>' +
      '<div class="pdfv-zoom">' +
      '<button type="button" class="pdfv-btn pdfv-icon" id="pdfv-minus" aria-label="Zoom out">−</button>' +
      '<button type="button" class="pdfv-btn pdfv-icon" id="pdfv-plus" aria-label="Zoom in">+</button>' +
      "</div>" +
      '<button type="button" class="pdfv-btn" id="pdfv-download">Download</button>' +
      "</div>" +
      '<div class="pdfv-stage" id="pdfv-stage" tabindex="0"></div>';
    document.body.appendChild(el);

    $("pdfv-back").addEventListener("click", requestClose);
    $("pdfv-minus").addEventListener("click", function () {
      setZoom(state.zoom / 1.25);
    });
    $("pdfv-plus").addEventListener("click", function () {
      setZoom(state.zoom * 1.25);
    });
    $("pdfv-download").addEventListener("click", function () {
      forceDownload(state.url, fileName(state.url));
    });

    var stage = $("pdfv-stage");
    stage.addEventListener("scroll", onStageScroll, { passive: true });
    stage.addEventListener(
      "wheel",
      function (e) {
        if (!state.open) return;
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        var next = state.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1);
        setZoom(next, true);
      },
      { passive: false }
    );

    var pinch = { active: false, start: 0, zoom: 1 };
    function touchDist(touches) {
      var dx = touches[0].clientX - touches[1].clientX;
      var dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    }
    stage.addEventListener(
      "touchstart",
      function (e) {
        if (e.touches.length === 2) {
          pinch.active = true;
          pinch.start = touchDist(e.touches);
          pinch.zoom = state.zoom;
        }
      },
      { passive: true }
    );
    stage.addEventListener(
      "touchmove",
      function (e) {
        if (!pinch.active || e.touches.length !== 2 || !pinch.start) return;
        var pages = $("pdfv-pages");
        if (!pages) return;
        var factor = touchDist(e.touches) / pinch.start;
        pages.style.transformOrigin = "top center";
        pages.style.transform = "scale(" + clamp(factor, 0.5, 2.5) + ")";
      },
      { passive: true }
    );
    stage.addEventListener(
      "touchend",
      function (e) {
        if (!pinch.active) return;
        if (e.touches.length >= 2) return;
        pinch.active = false;
        var pages = $("pdfv-pages");
        var factor = 1;
        if (pages && pages.style.transform) {
          var m = pages.style.transform.match(/scale\(([^)]+)\)/);
          if (m) factor = parseFloat(m[1]) || 1;
          pages.style.transform = "";
        }
        setZoom(pinch.zoom * factor);
      },
      { passive: true }
    );

    var lastTap = 0;
    stage.addEventListener("click", function (e) {
      if (e.target.closest("a, button")) return;
      var now = Date.now();
      if (now - lastTap < 320) {
        setZoom(state.zoom > 1.15 ? 1 : 2);
        lastTap = 0;
      } else {
        lastTap = now;
      }
    });

    return el;
  }

  var pdfJsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = root + "js/pdfjs/pdf.min.js";
      s.onload = function () {
        if (!window.pdfjsLib) {
          reject(new Error("PDF.js failed to load"));
          return;
        }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = root + "js/pdfjs/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      };
      s.onerror = function () {
        reject(new Error("Could not load the PDF reader"));
      };
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  function forceDownload(url, name) {
    fetchFile(url)
      .catch(function () {
        var raw = filesFallbackUrl(url);
        if (!raw) throw new Error("download failed");
        return fetchFile(raw);
      })
      .then(function (r) {
        return r.blob();
      })
      .then(function (blob) {
        var obj = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = obj;
        a.download = name || "document";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () {
          URL.revokeObjectURL(obj);
        }, 2500);
      })
      .catch(function () {
        var raw = filesFallbackUrl(url);
        window.open(raw || url, "_blank", "noopener");
      });
  }

  function unloadDocument() {
    state.renderGen += 1;
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    if (state.pdfTask && state.pdfTask.destroy) {
      try {
        state.pdfTask.destroy();
      } catch (err) {}
      state.pdfTask = null;
    }
    if (state.pdf) {
      try {
        state.pdf.destroy();
      } catch (err) {}
      state.pdf = null;
    }
    var stage = $("pdfv-stage");
    if (stage) stage.innerHTML = "";
    state.pageCount = 0;
    state.currentPage = 1;
  }

  function actuallyClose() {
    if (!state.open) return;
    unloadDocument();
    state.open = false;
    state.url = "";
    var el = $("pdf-viewer");
    if (el) el.hidden = true;
    document.body.classList.remove("pdfv-lock");
    document.documentElement.classList.remove("pdfv-lock");
    var focus = state.lastFocus;
    state.lastFocus = null;
    if (focus && typeof focus.focus === "function") {
      try {
        focus.focus();
      } catch (err) {}
    }
  }

  function requestClose() {
    if (!state.open) return;
    if (state.pushed) {
      state.pushed = false;
      history.back();
      return;
    }
    actuallyClose();
  }

  function openViewer(url, title, kind) {
    ensureDom();
    if (state.open && state.url === url) return;
    if (!state.open) {
      state.lastFocus = document.activeElement;
      try {
        history.pushState({ pdfv: 1 }, "", window.location.href);
        state.pushed = true;
      } catch (err) {
        state.pushed = false;
      }
    } else {
      unloadDocument();
    }
    state.open = true;
    state.url = url;
    state.title = title || fileName(url);
    state.kind = kind || "pdf";
    state.zoom = 1;
    var el = $("pdf-viewer");
    el.hidden = false;
    document.body.classList.add("pdfv-lock");
    document.documentElement.classList.add("pdfv-lock");
    $("pdfv-title").textContent = state.title;
    if (state.kind === "image") showImage();
    else showPdf();
    $("pdfv-back").focus();
  }

  function setZoom(next, debounce) {
    next = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(next - state.zoom) < 0.01 && !debounce) return;
    state.zoom = next;
    if (state.kind === "image") {
      applyImageZoom();
      return;
    }
    if (!state.pdf) return;
    if (debounce) {
      clearTimeout(state.zoomTimer);
      state.zoomTimer = setTimeout(function () {
        relayoutPages();
      }, 80);
    } else {
      relayoutPages();
    }
  }

  function applyImageZoom() {
    var img = document.querySelector("#pdfv-stage .pdfv-image");
    if (!img) return;
    img.style.width = Math.round(state.zoom * 100) + "%";
    setStatus(Math.round(state.zoom * 100) + "%");
  }

  function showImage() {
    var stage = $("pdfv-stage");
    setStatus("Image");
    stage.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.id = "pdfv-pages";
    wrap.className = "pdfv-pages pdfv-image-wrap";
    var img = document.createElement("img");
    img.className = "pdfv-image";
    img.alt = state.title;
    img.src = state.url;
    img.onload = function () {
      applyImageZoom();
    };
    img.onerror = function () {
      stage.innerHTML =
        '<p class="pdfv-msg">This image could not be opened. Use Download to save it.</p>';
      setStatus("Error");
    };
    wrap.appendChild(img);
    stage.appendChild(wrap);
  }

  function showPdf() {
    var gen = ++state.renderGen;
    var stage = $("pdfv-stage");
    stage.innerHTML = '<p class="pdfv-msg">Loading document…</p>';
    setStatus("Loading");
    loadPdfJs()
      .then(function (pdfjsLib) {
        if (gen !== state.renderGen) return null;
        function getDoc(url) {
          var task = pdfjsLib.getDocument({
            url: url,
            withCredentials: false,
            disableRange: true,
            disableStream: true,
            disableAutoFetch: true,
            isEvalSupported: false
          });
          state.pdfTask = task;
          task.onProgress = function (p) {
            if (gen !== state.renderGen) return;
            if (p && p.total) {
              var pct = Math.min(99, Math.round((p.loaded / p.total) * 100));
              setStatus("Loading " + pct + "%");
              var msg = stage.querySelector(".pdfv-msg");
              if (msg) msg.textContent = "Loading " + pct + "%";
            }
          };
          return task.promise;
        }
        return getDoc(state.url).catch(function () {
          var raw = filesFallbackUrl(state.url);
          if (!raw) throw new Error("pdf missing");
          return getDoc(raw);
        });
      })
      .then(function (pdf) {
        if (!pdf) return;
        if (gen !== state.renderGen) {
          pdf.destroy();
          return;
        }
        state.pdf = pdf;
        state.pageCount = pdf.numPages;
        return layoutPages(gen);
      })
      .catch(function () {
        if (gen !== state.renderGen) return;
        stage.innerHTML =
          '<p class="pdfv-msg">This document could not be opened in the viewer. Use Download to save it.</p>';
        setStatus("Error");
      });
  }

  function layoutPages(gen) {
    if (!state.pdf || gen !== state.renderGen) return Promise.resolve();
    var stage = $("pdfv-stage");
    var keepTop = stage.scrollTop;
    var keepHeight = stage.scrollHeight || 1;
    return state.pdf.getPage(1).then(function (first) {
      if (gen !== state.renderGen) return;
      var base = first.getViewport({ scale: 1 });
      var cssWidth = Math.max(280, stage.clientWidth - 24);
      var scale = (cssWidth / base.width) * state.zoom;
      var viewport = first.getViewport({ scale: scale });
      var pageW = Math.floor(viewport.width);
      var pageH = Math.floor(viewport.height);

      if (state.observer) {
        state.observer.disconnect();
        state.observer = null;
      }
      stage.innerHTML = "";
      var pages = document.createElement("div");
      pages.id = "pdfv-pages";
      pages.className = "pdfv-pages";
      var n = state.pageCount;
      var slots = [];
      for (var i = 1; i <= n; i++) {
        var slot = document.createElement("div");
        slot.className = "pdfv-slot";
        slot.dataset.page = String(i);
        slot.style.width = pageW + "px";
        slot.style.height = pageH + "px";
        slot.setAttribute("aria-label", "Page " + i);
        pages.appendChild(slot);
        slots.push(slot);
      }
      stage.appendChild(pages);
      if (keepHeight > 1) {
        var ratio = keepTop / keepHeight;
        stage.scrollTop = ratio * stage.scrollHeight;
      }

      state.observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            var pageNum = parseInt(entry.target.dataset.page, 10);
            if (pageNum) renderPage(pageNum, gen);
          });
        },
        { root: stage, rootMargin: "1200px 0px", threshold: 0.01 }
      );
      slots.forEach(function (slot) {
        state.observer.observe(slot);
      });
      setStatus("1 / " + n + " · " + Math.round(state.zoom * 100) + "%");
      updateCurrentPage();
    });
  }

  function relayoutPages() {
    var gen = ++state.renderGen;
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    layoutPages(gen);
  }

  function renderPage(pageNum, gen) {
    if (!state.pdf || gen !== state.renderGen) return;
    var slot = document.querySelector('#pdfv-stage .pdfv-slot[data-page="' + pageNum + '"]');
    if (!slot || slot.dataset.rendered === String(gen)) return;
    slot.dataset.rendered = String(gen);
    state.pdf
      .getPage(pageNum)
      .then(function (page) {
        if (gen !== state.renderGen) return;
        var stage = $("pdfv-stage");
        var base = page.getViewport({ scale: 1 });
        var cssWidth = Math.max(280, stage.clientWidth - 24);
        var scale = (cssWidth / base.width) * state.zoom;
        var viewport = page.getViewport({ scale: scale });
        var canvas = slot.querySelector("canvas") || document.createElement("canvas");
        var ctx = canvas.getContext("2d", { alpha: false });
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = Math.floor(viewport.width) + "px";
        canvas.style.height = Math.floor(viewport.height) + "px";
        slot.style.width = canvas.style.width;
        slot.style.height = canvas.style.height;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (!canvas.parentNode) {
          slot.textContent = "";
          slot.appendChild(canvas);
        }
        var render = page.render({
          canvasContext: ctx,
          viewport: viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined
        });
        return render.promise.then(function () {
          if (gen !== state.renderGen) return;
          slot.dataset.ready = "1";
        });
      })
      .catch(function () {
        if (gen !== state.renderGen) return;
        if (slot) slot.dataset.rendered = "";
      });
  }

  function updateCurrentPage() {
    var stage = $("pdfv-stage");
    if (!stage || !state.pageCount) return;
    var slots = stage.querySelectorAll(".pdfv-slot");
    var mid = stage.scrollTop + stage.clientHeight * 0.35;
    var current = 1;
    for (var i = 0; i < slots.length; i++) {
      var top = slots[i].offsetTop;
      if (top <= mid) current = i + 1;
      else break;
    }
    state.currentPage = current;
    setStatus(current + " / " + state.pageCount + " · " + Math.round(state.zoom * 100) + "%");
  }

  var scrollTimer = 0;
  function onStageScroll() {
    if (!state.open || state.kind !== "pdf") return;
    if (scrollTimer) return;
    scrollTimer = setTimeout(function () {
      scrollTimer = 0;
      updateCurrentPage();
    }, 80);
  }

  window.addEventListener("popstate", function () {
    if (state.open) {
      state.pushed = false;
      actuallyClose();
    }
  });

  window.addEventListener("keydown", function (e) {
    if (!state.open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      requestClose();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setZoom(state.zoom * 1.25);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      setZoom(state.zoom / 1.25);
    }
  });

  window.addEventListener("resize", function () {
    if (!state.open || state.kind !== "pdf" || !state.pdf) return;
    clearTimeout(state.resizeTimer);
    state.resizeTimer = setTimeout(function () {
      relayoutPages();
    }, 150);
  });

  document.addEventListener(
    "click",
    function (e) {
      if (e.defaultPrevented) return;
      if (e.button && e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest("a[href]");
      if (!a) return;
      if (a.closest("#pdf-viewer")) return;
      var href = a.getAttribute("href") || "";
      var kind = kindFromHref(href, a.getAttribute("data-viewer"));
      if (!kind) return;
      var card = a.closest(".homeowner-card");
      if (card && card.id && window.FactsMatterVisit) {
        window.FactsMatterVisit(card.id, "download");
      }
      e.preventDefault();
      e.stopPropagation();
      openViewer(a.href, titleFromAnchor(a), kind);
    },
    true
  );
})();
