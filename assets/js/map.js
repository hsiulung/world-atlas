/* Phase 8 世界地圖站 — SVG 路線疊加渲染（零依賴）
   資料格式見各系列頁內嵌的 window.MAP_PAGE：
   { stages: [ { id, title, sub, base:{src,w,h}, markers:[{id,name,x,y,region,vol,note}],
                 routes:[{id,name,vol,color,nodes:[markerId...]}] } ] }
*/
(function () {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function renderStage(stage, root) {
    var byId = {};
    stage.markers.forEach(function (m) { byId[m.id] = m; });

    var stageDiv = document.createElement("section");
    stageDiv.className = "map-block";
    stageDiv.innerHTML =
      "<h2></h2><p class='sub'></p>" +
      "<div class='map-stage'><img class='base' alt=''><svg class='overlay' preserveAspectRatio='none' aria-label='路線疊加圖'></svg></div>" +
      "<div class='route-controls'></div>" +
      "<div class='info-card'><span class='hint'>點選地圖上的標記（數字＝主角路線節點順序），查看地點簡介。</span></div>" +
      "<div class='place-list'><h2>地點一覽</h2><ul></ul></div>";
    stageDiv.querySelector("h2").textContent = stage.title;
    stageDiv.querySelector(".sub").textContent = stage.sub || "";
    var img = stageDiv.querySelector("img.base");
    img.src = stage.base.src;
    img.alt = stage.title + "底圖";
    var svg = stageDiv.querySelector("svg.overlay");
    svg.setAttribute("viewBox", "0 0 " + stage.base.w + " " + stage.base.h);
    root.appendChild(stageDiv);

    var info = stageDiv.querySelector(".info-card");
    function showInfo(m, routeName) {
      info.innerHTML = "";
      var h = document.createElement("h3"); h.textContent = m.name; info.appendChild(h);
      var meta = document.createElement("div"); meta.className = "meta";
      var parts = [];
      if (m.region) parts.push(m.region);
      if (m.vol) parts.push(m.vol);
      if (routeName) parts.push(routeName);
      meta.textContent = parts.join(" ・ ");
      info.appendChild(meta);
      var p = document.createElement("p"); p.textContent = m.note || ""; info.appendChild(p);
    }

    /* 路線層 */
    var routeGroups = {};
    (stage.routes || []).forEach(function (r) {
      var g = el("g", { "class": "route-layer", "data-route": r.id }, svg);
      var pts = r.nodes.map(function (id) { var m = byId[id]; return m.x + "," + m.y; }).join(" ");
      el("polyline", { "class": "route-line", points: pts, stroke: r.color }, g);
      routeGroups[r.id] = g;
    });

    /* 標記層 */
    var nodeGroups = {};
    function addNode(m, label, color, routeId) {
      var g = el("g", { "class": "node" + (routeId ? "" : " place"), "data-id": m.id }, svg);
      if (color) g.style.setProperty("--accent", color);
      var c = el("circle", { "class": "pin", cx: m.x, cy: m.y, r: routeId ? 15 : 11 }, g);
      if (color) { c.style.stroke = color; }
      var t = el("text", { "class": "num", x: m.x, y: m.y + 1, "font-size": routeId ? 16 : 12 }, g);
      t.textContent = label;
      if (color) t.style.fill = color;
      var lx = m.x + 22, anchor = "start";
      if (m.x > stage.base.w * 0.78) { lx = m.x - 22; anchor = "end"; }
      var lt = el("text", { "class": "lbl", x: lx, y: m.y, "text-anchor": anchor }, g);
      lt.textContent = m.name;
      g.addEventListener("click", function () {
        svg.querySelectorAll(".node").forEach(function (n) { n.classList.remove("is-active"); });
        g.classList.add("is-active");
        showInfo(m, routeId ? routeNameOf(routeId) : null);
        if (color) { info.style.borderLeftColor = color; }
      });
      return g;
    }
    function routeNameOf(id) {
      var r = (stage.routes || []).filter(function (x) { return x.id === id; })[0];
      return r ? r.name : null;
    }

    var inRoute = {};
    (stage.routes || []).forEach(function (r) {
      r.nodes.forEach(function (id, i) {
        inRoute[id] = true;
        nodeGroups[id] = addNode(byId[id], String(i + 1), r.color, r.id);
      });
    });
    stage.markers.forEach(function (m) {
      if (!inRoute[m.id]) addNode(m, "・", null, null);
    });

    /* 路線開關 */
    var controls = stageDiv.querySelector(".route-controls");
    (stage.routes || []).forEach(function (r) {
      var b = document.createElement("button");
      b.className = "route-toggle"; b.setAttribute("aria-pressed", "true");
      b.innerHTML = "<span class='swatch'></span><span class='rname'></span><span class='vol'></span>";
      b.querySelector(".swatch").style.background = r.color;
      b.querySelector(".rname").textContent = r.name;
      b.querySelector(".vol").textContent = r.vol || "";
      b.addEventListener("click", function () {
        var on = b.getAttribute("aria-pressed") === "true";
        b.setAttribute("aria-pressed", String(!on));
        routeGroups[r.id].classList.toggle("route-off", on);
        r.nodes.forEach(function (id) {
          if (nodeGroups[id]) nodeGroups[id].classList.toggle("node-off", on);
        });
      });
      controls.appendChild(b);
    });
    if (!stage.routes || !stage.routes.length) controls.style.display = "none";

    /* 地點一覽 */
    var ul = stageDiv.querySelector(".place-list ul");
    stage.markers.forEach(function (m) {
      var li = document.createElement("li");
      var b = document.createElement("b"); b.textContent = m.name; li.appendChild(b);
      var s = document.createElement("span");
      s.textContent = [m.region, m.vol].filter(Boolean).join(" ・ ");
      li.appendChild(s);
      li.addEventListener("click", function () { showInfo(m, null); info.scrollIntoView({ behavior: "smooth", block: "center" }); });
      ul.appendChild(li);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var root = document.getElementById("map-root");
    if (root && window.MAP_PAGE) window.MAP_PAGE.stages.forEach(function (s) { renderStage(s, root); });

    var btn = document.getElementById("theme-btn");
    if (btn) {
      btn.addEventListener("click", function () {
        var cur = document.documentElement.getAttribute("data-theme");
        document.documentElement.setAttribute("data-theme", cur === "dark" ? "light" : "dark");
      });
    }
  });
})();
