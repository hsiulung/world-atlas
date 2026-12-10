/* Phase 8 世界地圖站 — SVG 路線疊加渲染（零依賴）
   資料格式見各系列頁內嵌的 window.MAP_PAGE：
   { stages: [ { id, title, sub, base:{src,w,h}, markers:[{id,name,x,y,region,vol,note}],
                 routes:[{id,name,vol,color,nodes:[markerId...]}] } ] }

   互動（2026-12-10 改進）：
   - 右側旅程欄：依路線分組列出全部節點（序號／卷冊／地點），點選或以
     上一步／下一步（鍵盤 ←／→）逐步走完整條旅程，同步高亮地圖節點。
   - 起點／終點以「起」「終」印章徽章標示並置於最上層，載入時即選定
     第一步，起點不被資訊卡遮住（資訊卡移入右欄）。
   - 地圖可滾輪縮放、拖曳平移（含雙指捏合），點選旅程節點自動聚焦。
*/
(function () {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var controllers = [];
  var activeController = null;

  function el(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function textWidth(s, fontSize) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      w += (s.charCodeAt(i) > 0x2e7f ? 1.0 : 0.58) * fontSize;
    }
    return w;
  }

  function renderStage(stage, root) {
    var routes = stage.routes || [];
    var byId = {};
    stage.markers.forEach(function (m) { byId[m.id] = m; });

    /* 旅程步驟（跨路線攤平，保留分組）與地點的路線歸屬 */
    var steps = [];
    var occOf = {};   /* markerId -> [{route, idx, marker, key}] */
    routes.forEach(function (r) {
      r.nodes.forEach(function (id, i) {
        var step = { route: r, idx: i, marker: byId[id], key: r.id + ":" + i };
        steps.push(step);
        (occOf[id] = occOf[id] || []).push(step);
      });
    });
    function isStart(m) { return (occOf[m.id] || []).some(function (s) { return s.idx === 0; }); }
    function isEnd(m) {
      return (occOf[m.id] || []).some(function (s) { return s.idx === s.route.nodes.length - 1; });
    }
    var routeOn = {};
    routes.forEach(function (r) { routeOn[r.id] = true; });

    /* ---------- DOM ---------- */
    var stageDiv = document.createElement("section");
    stageDiv.className = "map-block";
    stageDiv.innerHTML =
      "<h2></h2><p class='sub'></p>" +
      "<div class='map-layout'>" +
        "<div class='map-main'>" +
          "<div class='map-stage'>" +
            "<div class='map-canvas'><img class='base' alt=''>" +
            "<svg class='overlay' preserveAspectRatio='none' aria-label='路線疊加圖'></svg></div>" +
            "<div class='map-hint'>滾輪縮放・拖曳平移・←／→ 逐步走旅程</div>" +
            "<div class='map-tools'>" +
              "<button type='button' data-act='in' aria-label='放大'>＋</button>" +
              "<button type='button' data-act='out' aria-label='縮小'>－</button>" +
              "<button type='button' data-act='reset'>重設檢視</button>" +
            "</div>" +
          "</div>" +
          "<div class='route-controls' aria-label='路線開關'></div>" +
        "</div>" +
        "<aside class='journey-rail' aria-label='主角旅程'>" +
          "<div class='journey-head'>" +
            "<h3>主角旅程</h3><span class='journey-count'></span>" +
          "</div>" +
          "<div class='journey-nav'>" +
            "<button type='button' class='step-btn' data-act='prev'>← 上一步</button>" +
            "<button type='button' class='step-btn' data-act='next'>下一步 →</button>" +
          "</div>" +
          "<div class='journey-progress'><span></span></div>" +
          "<div class='info-card journey-info'></div>" +
          "<div class='journey-list'></div>" +
        "</aside>" +
      "</div>" +
      "<div class='place-list'><h2>地點一覽</h2><ul></ul></div>";
    stageDiv.querySelector("h2").textContent = stage.title;
    stageDiv.querySelector(".sub").textContent = stage.sub || "";
    var stageEl = stageDiv.querySelector(".map-stage");
    var canvas = stageDiv.querySelector(".map-canvas");
    var img = stageDiv.querySelector("img.base");
    img.src = stage.base.src;
    img.alt = stage.title + "底圖";
    img.draggable = false;
    stageEl.style.aspectRatio = stage.base.w + " / " + stage.base.h;
    var svg = stageDiv.querySelector("svg.overlay");
    svg.setAttribute("viewBox", "0 0 " + stage.base.w + " " + stage.base.h);
    root.appendChild(stageDiv);

    var info = stageDiv.querySelector(".journey-info");
    var countEl = stageDiv.querySelector(".journey-count");
    var progressEl = stageDiv.querySelector(".journey-progress span");
    var listEl = stageDiv.querySelector(".journey-list");
    var prevBtn = stageDiv.querySelector("[data-act='prev']");
    var nextBtn = stageDiv.querySelector("[data-act='next']");

    /* ---------- 檢視（縮放／平移） ---------- */
    var view = { scale: 1, tx: 0, ty: 0 };
    function applyView(animate) {
      var W = stageEl.clientWidth, H = stageEl.clientHeight;
      view.scale = clamp(view.scale, 1, 4);
      view.tx = clamp(view.tx, W * (1 - view.scale), 0);
      view.ty = clamp(view.ty, H * (1 - view.scale), 0);
      canvas.classList.toggle("anim", !!animate);
      canvas.style.transform =
        "translate(" + view.tx + "px," + view.ty + "px) scale(" + view.scale + ")";
    }
    function zoomAt(cx, cy, factor, animate) {
      var ns = clamp(view.scale * factor, 1, 4);
      var k = ns / view.scale;
      view.tx = cx - (cx - view.tx) * k;
      view.ty = cy - (cy - view.ty) * k;
      view.scale = ns;
      applyView(animate);
    }
    function focusMarker(m) {
      var W = stageEl.clientWidth, H = stageEl.clientHeight;
      view.scale = view.scale < 1.7 ? 1.85 : Math.min(view.scale, 2.4);
      view.tx = W / 2 - (m.x / stage.base.w) * W * view.scale;
      view.ty = H / 2 - (m.y / stage.base.h) * H * view.scale;
      applyView(true);
    }
    function resetView() { view = { scale: 1, tx: 0, ty: 0 }; applyView(true); }

    stageEl.querySelectorAll(".map-tools button").forEach(function (b) {
      b.addEventListener("click", function () {
        var W = stageEl.clientWidth, H = stageEl.clientHeight;
        if (b.dataset.act === "in") zoomAt(W / 2, H / 2, 1.35, true);
        else if (b.dataset.act === "out") zoomAt(W / 2, H / 2, 1 / 1.35, true);
        else resetView();
      });
    });
    stageEl.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = stageEl.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0016), false);
    }, { passive: false });

    var pointers = {};
    var dragDist = 0, suppressClickUntil = 0, pinchDist = 0;
    stageEl.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".map-tools")) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      dragDist = 0;
      if (Object.keys(pointers).length === 2) {
        var p = Object.values(pointers);
        pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      }
      stageEl.setPointerCapture(e.pointerId);
      stageEl.classList.add("grabbing");
      canvas.classList.remove("anim");
    });
    stageEl.addEventListener("pointermove", function (e) {
      var prev = pointers[e.pointerId];
      if (!prev) return;
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var p = Object.values(pointers);
        var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        var r = stageEl.getBoundingClientRect();
        if (pinchDist > 0) {
          zoomAt((p[0].x + p[1].x) / 2 - r.left, (p[0].y + p[1].y) / 2 - r.top, d / pinchDist, false);
        }
        pinchDist = d;
        dragDist += Math.abs(dx) + Math.abs(dy);
      } else if (ids.length === 1) {
        dragDist += Math.abs(dx) + Math.abs(dy);
        if (dragDist > 3) { view.tx += dx; view.ty += dy; applyView(false); }
      }
    });
    function endPointer(e) {
      delete pointers[e.pointerId];
      if (!Object.keys(pointers).length) stageEl.classList.remove("grabbing");
      if (dragDist > 6) suppressClickUntil = Date.now() + 250;
    }
    stageEl.addEventListener("pointerup", endPointer);
    stageEl.addEventListener("pointercancel", endPointer);
    stageEl.addEventListener("click", function (e) {
      if (Date.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    /* ---------- 路線與標記 ---------- */
    var unit = stage.base.w / 1280;
    var pinR = 17 * unit;
    var labelFont = Math.round(21 * unit);
    var routesLayer = el("g", { "class": "routes-layer" }, svg);
    var nodesLayer = el("g", { "class": "nodes-layer" }, svg);
    var routeGroups = {};
    routes.forEach(function (r) {
      var g = el("g", { "class": "route-layer", "data-route": r.id }, routesLayer);
      var pts = r.nodes.map(function (id) { var m = byId[id]; return m.x + "," + m.y; }).join(" ");
      el("polyline", {
        "class": "route-casing", points: pts,
        "stroke-width": (12 * unit).toFixed(1)
      }, g);
      el("polyline", {
        "class": "route-line", points: pts, stroke: r.color,
        "stroke-width": (6.5 * unit).toFixed(1)
      }, g);
      routeGroups[r.id] = g;
    });

    var nodeGroups = {};
    function addNode(m) {
      var occ = occOf[m.id] || [];
      var primary = occ[0] || null;
      var start = isStart(m), end = isEnd(m);
      var r = pinR * (start || end ? 1.22 : 1);
      var g = el("g", {
        "class": "node" + (primary ? "" : " place") + (start ? " is-start" : "") + (end ? " is-end" : ""),
        "data-id": m.id, tabindex: "0", role: "button",
        "aria-label": m.name + (start ? "（旅途起點）" : "") + (end ? "（旅途終點）" : "")
      }, nodesLayer);
      var title = el("title", {}, g);
      title.textContent = m.name;
      el("circle", { "class": "halo", cx: m.x, cy: m.y, r: (r * 1.8).toFixed(1) }, g);
      var pin = el("circle", { "class": "pin", cx: m.x, cy: m.y, r: r.toFixed(1) }, g);
      if (primary) pin.style.stroke = primary.route.color;
      var num = el("text", {
        "class": "num", x: m.x, y: m.y + 1,
        "font-size": Math.round((primary ? 17 : 13) * unit)
      }, g);
      num.textContent = primary ? String(primary.idx + 1) : "・";
      if (primary) num.style.fill = primary.route.color;

      /* 起／終印章徽章（置於標記上方，永遠在最上層） */
      var badges = [];
      if (start) badges.push({ ch: "起", cls: "badge-start" });
      if (end) badges.push({ ch: "終", cls: "badge-end" });
      badges.forEach(function (b, i) {
        var br = pinR * 0.78;
        var bx = m.x + (badges.length === 1 ? r * 0.92 : (i === 0 ? -r * 0.92 : r * 0.92));
        var by = m.y - r * 0.92;
        el("circle", { "class": "badge " + b.cls, cx: bx.toFixed(1), cy: by.toFixed(1), r: br.toFixed(1) }, g);
        var bt = el("text", {
          "class": "badge-text", x: bx.toFixed(1), y: (by + 1).toFixed(1),
          "font-size": Math.round(br * 1.15)
        }, g);
        bt.textContent = b.ch;
      });

      /* 地名標籤（半透明白底藥丸，避免被底圖吃掉） */
      var fs = primary ? labelFont : Math.round(labelFont * 0.85);
      var tw = textWidth(m.name, fs);
      var padX = 9 * unit, lh = fs * 1.5;
      var onLeft = m.x > stage.base.w * 0.7;
      var lx = onLeft ? m.x - r - 10 * unit - tw - padX * 2 : m.x + r + 10 * unit;
      lx = clamp(lx, 4, stage.base.w - tw - padX * 2 - 4);
      var ly = clamp(m.y - lh / 2, 4, stage.base.h - lh - 4);
      el("rect", {
        "class": "lbl-bg", x: lx.toFixed(1), y: ly.toFixed(1),
        width: (tw + padX * 2).toFixed(1), height: lh.toFixed(1), rx: (lh / 2).toFixed(1)
      }, g);
      var lt = el("text", {
        "class": "lbl", x: (lx + padX).toFixed(1), y: (ly + lh / 2 + 1).toFixed(1),
        "font-size": fs
      }, g);
      lt.textContent = m.name;

      g.addEventListener("click", function () { selectMarker(m, false); });
      g.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectMarker(m, true); }
      });
      nodeGroups[m.id] = g;
      return g;
    }
    /* 繪製順序：一般地點 → 路線節點 → 起／終節點（最上層，不被遮住） */
    stage.markers.filter(function (m) { return !occOf[m.id]; }).forEach(addNode);
    stage.markers.filter(function (m) { return occOf[m.id] && !isStart(m) && !isEnd(m); }).forEach(addNode);
    stage.markers.filter(function (m) { return isStart(m) || isEnd(m); }).forEach(addNode);

    /* ---------- 旅程欄 ---------- */
    var rowOf = {};    /* step.key -> button */
    var groupOf = {};  /* route.id -> group div */
    routes.forEach(function (r) {
      var group = document.createElement("div");
      group.className = "journey-group";
      group.dataset.route = r.id;
      var head = document.createElement("button");
      head.type = "button";
      head.className = "journey-group-head";
      head.innerHTML = "<span class='swatch'></span><span class='gname'></span><span class='gvol'></span>";
      head.querySelector(".swatch").style.background = r.color;
      head.querySelector(".gname").textContent = r.name;
      head.querySelector(".gvol").textContent = r.vol || "";
      head.title = "從這條路線的第一站開始";
      head.addEventListener("click", function () {
        var first = steps.filter(function (s) { return s.route === r; })[0];
        if (first) selectStep(first, true);
      });
      group.appendChild(head);
      var ol = document.createElement("ol");
      ol.className = "journey-steps";
      r.nodes.forEach(function (id, i) {
        var m = byId[id];
        var li = document.createElement("li");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "step-row";
        btn.innerHTML =
          "<span class='step-num'></span>" +
          "<span class='step-main'><span class='step-vol'></span><span class='step-name'></span></span>" +
          "<span class='step-tags'></span>";
        var numEl = btn.querySelector(".step-num");
        numEl.textContent = i + 1;
        numEl.style.borderColor = r.color;
        numEl.style.color = r.color;
        btn.querySelector(".step-vol").textContent = m.vol || r.vol || "";
        btn.querySelector(".step-name").textContent = m.name;
        var tags = btn.querySelector(".step-tags");
        if (i === 0) tags.innerHTML += "<span class='tag tag-start'>起</span>";
        if (i === r.nodes.length - 1) tags.innerHTML += "<span class='tag tag-end'>終</span>";
        btn.addEventListener("click", function () {
          selectStep(steps.filter(function (s) { return s.key === r.id + ":" + i; })[0], true);
        });
        li.appendChild(btn);
        ol.appendChild(li);
        rowOf[r.id + ":" + i] = btn;
      });
      group.appendChild(ol);
      listEl.appendChild(group);
      groupOf[r.id] = group;
    });

    /* ---------- 選取狀態 ---------- */
    var current = null;   /* 目前 step 或 null */
    function visibleSteps() { return steps.filter(function (s) { return routeOn[s.route.id]; }); }

    function showInfo(m, step) {
      info.innerHTML = "";
      var h = document.createElement("h3");
      h.textContent = m.name;
      if (step && step.idx === 0) h.innerHTML += " <span class='tag tag-start'>起點</span>";
      if (step && step.idx === step.route.nodes.length - 1) h.innerHTML += " <span class='tag tag-end'>終點</span>";
      info.appendChild(h);
      var meta = document.createElement("div");
      meta.className = "meta";
      var parts = [];
      if (step) parts.push(step.route.name + "・第 " + (step.idx + 1) + " 站");
      if (m.region) parts.push(m.region);
      if (m.vol) parts.push(m.vol);
      meta.textContent = parts.join(" ・ ");
      info.appendChild(meta);
      var p = document.createElement("p");
      p.textContent = m.note || "";
      info.appendChild(p);
      info.style.borderLeftColor = step ? step.route.color : "";
    }
    function showHint() {
      info.innerHTML = "<span class='hint'>點選右側旅程清單或地圖標記，查看地點簡介；用「下一步」依序走完整條旅程。</span>";
      info.style.borderLeftColor = "";
    }

    function refreshChrome() {
      var vis = visibleSteps();
      var pos = current ? vis.indexOf(current) : -1;
      countEl.textContent = vis.length
        ? "第 " + (pos >= 0 ? pos + 1 : "—") + " / " + vis.length + " 站"
        : "路線已全數關閉";
      progressEl.style.width = vis.length && pos >= 0
        ? ((pos + 1) / vis.length * 100) + "%" : "0%";
      prevBtn.disabled = pos <= 0;
      nextBtn.disabled = pos < 0 ? !vis.length : pos >= vis.length - 1;
      Object.keys(rowOf).forEach(function (k) {
        var on = current && k === current.key;
        rowOf[k].classList.toggle("is-current", !!on);
        if (on) rowOf[k].setAttribute("aria-current", "step");
        else rowOf[k].removeAttribute("aria-current");
      });
      routes.forEach(function (r) {
        routeGroups[r.id].classList.toggle(
          "route-dim", !!(current && current.route !== r && routeOn[r.id]));
      });
    }
    function scrollRowIntoList(row) {
      var top = row.offsetTop - listEl.offsetTop;
      if (top < listEl.scrollTop) listEl.scrollTop = top - 6;
      else if (top + row.offsetHeight > listEl.scrollTop + listEl.clientHeight) {
        listEl.scrollTop = top + row.offsetHeight - listEl.clientHeight + 6;
      }
    }
    function highlightNode(m) {
      Object.keys(nodeGroups).forEach(function (id) {
        nodeGroups[id].classList.toggle("is-active", id === m.id);
      });
      var g = nodeGroups[m.id];
      if (g && g.parentNode === nodesLayer) nodesLayer.appendChild(g); /* 提到最上層 */
    }

    function selectStep(step, focus) {
      if (!step) return;
      current = step;
      highlightNode(step.marker);
      showInfo(step.marker, step);
      refreshChrome();
      var row = rowOf[step.key];
      if (row) scrollRowIntoList(row);
      if (focus) focusMarker(step.marker);
    }
    function selectMarker(m, focus) {
      var occ = (occOf[m.id] || []).filter(function (s) { return routeOn[s.route.id]; });
      if (occ.length) {
        var keep = current && occ.indexOf(current) >= 0 ? current : occ[0];
        selectStep(keep, focus);
      } else {
        current = null;
        highlightNode(m);
        showInfo(m, null);
        refreshChrome();
        if (focus) focusMarker(m);
      }
    }
    function stepBy(delta) {
      var vis = visibleSteps();
      if (!vis.length) return;
      var pos = current ? vis.indexOf(current) : -1;
      var next = pos < 0 ? (delta > 0 ? vis[0] : vis[vis.length - 1])
                         : vis[clamp(pos + delta, 0, vis.length - 1)];
      if (next && next !== current) selectStep(next, true);
    }
    prevBtn.addEventListener("click", function () { stepBy(-1); });
    nextBtn.addEventListener("click", function () { stepBy(1); });

    /* ---------- 路線開關（同步旅程清單） ---------- */
    var controls = stageDiv.querySelector(".route-controls");
    routes.forEach(function (r) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "route-toggle";
      b.setAttribute("aria-pressed", "true");
      b.innerHTML = "<span class='swatch'></span><span class='rname'></span><span class='vol'></span>";
      b.querySelector(".swatch").style.background = r.color;
      b.querySelector(".rname").textContent = r.name;
      b.querySelector(".vol").textContent = r.vol || "";
      b.addEventListener("click", function () {
        routeOn[r.id] = !routeOn[r.id];
        b.setAttribute("aria-pressed", String(routeOn[r.id]));
        routeGroups[r.id].classList.toggle("route-off", !routeOn[r.id]);
        if (groupOf[r.id]) groupOf[r.id].style.display = routeOn[r.id] ? "" : "none";
        stage.markers.forEach(function (m) {
          var occ = occOf[m.id] || [];
          var dim = occ.length > 0 && occ.every(function (s) { return !routeOn[s.route.id]; });
          nodeGroups[m.id].classList.toggle("node-off", dim);
        });
        if (current && !routeOn[current.route.id]) {
          var vis = visibleSteps();
          if (vis.length) selectStep(vis[0], false);
          else { current = null; showHint(); refreshChrome(); }
        } else {
          refreshChrome();
        }
      });
      controls.appendChild(b);
    });
    if (!routes.length) {
      controls.style.display = "none";
      stageDiv.querySelector(".journey-rail").style.display = "none";
    }

    /* ---------- 地點一覽 ---------- */
    var ul = stageDiv.querySelector(".place-list ul");
    stage.markers.forEach(function (m) {
      var li = document.createElement("li");
      var b = document.createElement("b"); b.textContent = m.name; li.appendChild(b);
      var s = document.createElement("span");
      s.textContent = [m.region, m.vol].filter(Boolean).join(" ・ ");
      li.appendChild(s);
      li.addEventListener("click", function () {
        selectMarker(m, true);
        stageEl.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      ul.appendChild(li);
    });

    /* ---------- 初始化：選定第一步，起點即刻可見（不縮放、不遮擋） ---------- */
    var controller = { root: stageDiv, stepBy: stepBy };
    controllers.push(controller);
    if (!activeController) activeController = controller;
    stageDiv.addEventListener("pointerdown", function () { activeController = controller; });
    stageDiv.addEventListener("focusin", function () { activeController = controller; });
    if (steps.length) selectStep(steps[0], false);
    else { showHint(); refreshChrome(); }
    applyView(false);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var root = document.getElementById("map-root");
    if (root && window.MAP_PAGE) window.MAP_PAGE.stages.forEach(function (s) { renderStage(s, root); });

    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (!activeController) return;
      if (e.key === "ArrowRight") { e.preventDefault(); activeController.stepBy(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); activeController.stepBy(-1); }
    });

    var btn = document.getElementById("theme-btn");
    if (btn) {
      btn.addEventListener("click", function () {
        var cur = document.documentElement.getAttribute("data-theme");
        document.documentElement.setAttribute("data-theme", cur === "dark" ? "light" : "dark");
      });
    }
  });
})();
