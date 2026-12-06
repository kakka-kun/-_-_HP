// ===== コピー・開発者ツール対策（抑止目的） =====
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (
    e.key === "F12" ||
    ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c", "k"].includes(k)) ||
    ((e.ctrlKey || e.metaKey) && ["u", "s"].includes(k)) ||
    (e.metaKey && e.altKey && ["i", "j", "u"].includes(k))
  ) {
    e.preventDefault();
  }
});
document.addEventListener("dragstart", (e) => e.target.tagName === "IMG" && e.preventDefault());

(async () => {
  const S = window.SITE;
  const [ghRes, snsRes, galRes] = await Promise.allSettled([
    fetch("data/github.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw r; return r.json(); }),
    fetch("data/sns.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw r; return r.json(); }),
    fetch("gallery/gallery.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw r; return r.json(); })
  ]);
  if (ghRes.status === "fulfilled") Object.assign(S, ghRes.value);
  S.mods = S.mods || [];
  S.clientMods = S.clientMods || [];
  S.sns = snsRes.status === "fulfilled" ? snsRes.value.members || [] : [];
  if (galRes.status === "fulfilled") {
    const raw = Array.isArray(galRes.value) ? galRes.value : galRes.value.items || [];
    if (raw.length) {
      S.gallery = raw.slice().sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0));
    }
  }
  S.gallery = S.gallery || [];

  const $ = (s) => document.querySelector(s);
  const esc = (t) =>
    String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ===== 0. 画像拡張子の自動判別・フォールバック機構 =====
  // 拡張子省略時や拡張子変更時でも webp / png / jpg / jpeg / gif / avif / svg / bmp 等を自動解決
  const IMG_EXTS = [
    ".webp", ".png", ".jpg", ".jpeg", ".gif", ".avif", ".svg", ".apng", ".jfif", ".bmp", ".ico", ".tif", ".tiff",
    ".WEBP", ".PNG", ".JPG", ".JPEG", ".GIF", ".AVIF", ".SVG", ".BMP"
  ];
  const resolvedImgCache = new Map();

  function normalizeImgPath(raw, defaultDir = "") {
    let s = String(raw ?? "").trim().replace(/\\/g, "/");
    if (!s) return "";
    if (/^(https?:|data:|blob:|\/)/i.test(s)) return s;
    if (defaultDir && !s.includes("/")) s = `${defaultDir.replace(/\/$/, "")}/${s}`;
    const qIdx = s.indexOf("?");
    const pathPart = qIdx >= 0 ? s.slice(0, qIdx) : s;
    const queryPart = qIdx >= 0 ? s.slice(qIdx) : "";
    const encoded = pathPart
      .split("/")
      .map((seg) => {
        try { return encodeURIComponent(decodeURIComponent(seg)); }
        catch { return encodeURIComponent(seg); }
      })
      .join("/");
    return encoded + queryPart;
  }

  function splitImgExt(url) {
    const qIdx = url.indexOf("?");
    const clean = qIdx >= 0 ? url.slice(0, qIdx) : url;
    const query = qIdx >= 0 ? url.slice(qIdx) : "";
    const m = clean.match(/^(.*?)(\.[a-zA-Z0-9]{2,5})$/);
    if (m && IMG_EXTS.some((e) => e.toLowerCase() === m[2].toLowerCase())) {
      return { base: m[1], ext: m[2], query };
    }
    return { base: clean, ext: "", query };
  }

  function buildImgCandidates(raw, defaultDir = "") {
    const cacheKey = `${defaultDir}::${raw}`;
    if (resolvedImgCache.has(cacheKey)) return [resolvedImgCache.get(cacheKey)];
    const norm = normalizeImgPath(raw, defaultDir);
    if (!norm) return [];
    if (/^(https?:|data:|blob:)/i.test(norm)) return [norm];
    const { base, ext, query } = splitImgExt(norm);
    const list = [];
    if (ext) list.push(`${base}${ext}${query}`);
    for (const e of IMG_EXTS) {
      const cand = `${base}${e}${query}`;
      if (!list.includes(cand)) list.push(cand);
    }
    return list;
  }

  function setSmartImg(img, raw, defaultDir = "", fallbackLogo = false, extraFallback = "") {
    if (!img) return;
    const cacheKey = `${defaultDir}::${raw}`;
    const cands = buildImgCandidates(raw, defaultDir);
    if (extraFallback && !cands.includes(extraFallback)) cands.push(extraFallback);
    if (!cands.length) {
      if (fallbackLogo && raw !== S.logo) setSmartImg(img, S.logo, "assets", false);
      return;
    }
    const token = (img._smartToken = (img._smartToken || 0) + 1);
    let idx = 0;

    img.onload = () => {
      if (img._smartToken !== token) return;
      resolvedImgCache.set(cacheKey, cands[idx]);
    };
    img.onerror = () => {
      if (img._smartToken !== token) return;
      idx++;
      if (idx < cands.length) {
        img.src = cands[idx];
      } else if (fallbackLogo && raw !== S.logo) {
        setSmartImg(img, S.logo, "assets", false);
      }
    };
    img.src = cands[0];
  }

  function bindSmartImages() {
    document.querySelectorAll("img[data-src]").forEach((img) => {
      const raw = img.dataset.src;
      if (img._boundRaw === raw) return;
      img._boundRaw = raw;
      setSmartImg(img, raw, img.dataset.dir || "", img.dataset.fallbackLogo === "1", img.dataset.socialIcon || "");
    });
    document.querySelectorAll("img:not([data-src]):not([data-logo])").forEach((img) => {
      if (img._staticBound) return;
      img._staticBound = true;
      const orig = img.getAttribute("src");
      if (!orig) return;
      img.addEventListener("error", function onFirstErr() {
        img.removeEventListener("error", onFirstErr);
        setSmartImg(img, orig, "", false);
      });
    });
  }

  // ===== 1. 共通SVG定義・緩やかな波演出の注入 =====
  function makePhotoWaveClip(nx, ny, ax, ay, ix, iy) {
    const x0 = ix, x1 = 1 - ix, y0 = iy, y1 = 1 - iy;
    const dx = (x1 - x0) / (nx * 2), dy = (y1 - y0) / (ny * 2);
    const d = [`M${x0.toFixed(4)},${y0.toFixed(4)}`];
    for (let i = 0; i < nx * 2; i++)
      d.push(`Q${(x0 + (i + 0.5) * dx).toFixed(4)},${(y0 + (i % 2 === 0 ? -ay : ay)).toFixed(4)} ${(x0 + (i + 1) * dx).toFixed(4)},${y0.toFixed(4)}`);
    for (let i = 0; i < ny * 2; i++)
      d.push(`Q${(x1 + (i % 2 === 0 ? ax : -ax)).toFixed(4)},${(y0 + (i + 0.5) * dy).toFixed(4)} ${x1.toFixed(4)},${(y0 + (i + 1) * dy).toFixed(4)}`);
    for (let i = 0; i < nx * 2; i++)
      d.push(`Q${(x1 - (i + 0.5) * dx).toFixed(4)},${(y1 + (i % 2 === 0 ? ay : -ay)).toFixed(4)} ${(x1 - (i + 1) * dx).toFixed(4)},${y1.toFixed(4)}`);
    for (let i = 0; i < ny * 2; i++)
      d.push(`Q${(x0 + (i % 2 === 0 ? -ax : ax)).toFixed(4)},${(y1 - (i + 0.5) * dy).toFixed(4)} ${x0.toFixed(4)},${(y1 - (i + 1) * dy).toFixed(4)}`);
    return d.join(" ") + "Z";
  }

  const svgDefs = document.createElement("div");
  svgDefs.className = "svg-defs";
  svgDefs.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
    <defs>
      <clipPath id="wavy-photo" clipPathUnits="objectBoundingBox">
        <path d="${makePhotoWaveClip(3, 2, 0.007, 0.009, 0.009, 0.011)}"/>
      </clipPath>
    </defs>
  </svg>`;
  document.body.prepend(svgDefs);

  // ヘッダー下部の緩やかな波ライン（ソリッドカラー）
  const hd = document.getElementById("hd");
  if (hd) {
    const hw = document.createElement("div");
    hw.className = "hd-wave";
    hw.innerHTML = `<svg viewBox="0 0 1200 12" preserveAspectRatio="none">
      <path d="M0,6 Q150,1 300,6 T600,6 T900,6 T1200,6" fill="none" stroke="#c94a7c" stroke-width="2"/>
    </svg>`;
    hd.appendChild(hw);
  }

  // 共通：ロゴ反映（任意の画像拡張子に自動対応）
  document.querySelectorAll("[data-logo]").forEach((i) => setSmartImg(i, S.logo, "assets", false));

  // HERO装飾（控えめな魔法陣・ラベル・落ち着いたマーキー帯）
  const hero = $(".hero");
  if (hero) {
    const hLogo = hero.querySelector(".hero-logo");
    if (hLogo) {
      const kicker = document.createElement("div");
      kicker.className = "hero-kicker";
      kicker.textContent = "✦ PRIVATE SERVER EVENT ✦";
      hero.insertBefore(kicker, hLogo);

      const halo = document.createElement("div");
      halo.className = "logo-halo";
      hLogo.parentNode.insertBefore(halo, hLogo);
      halo.appendChild(hLogo);
    }

    const mc = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    mc.setAttribute("viewBox", "0 0 600 600");
    mc.setAttribute("class", "magic-circle");
    mc.innerHTML = `
      <g class="mc-outer" fill="none" stroke="#c94a7c">
        <circle cx="300" cy="300" r="276" stroke-width="1.4" stroke-dasharray="8 10"/>
        <circle cx="300" cy="300" r="254" stroke-width="1.1"/>
        <polygon points="300,46 520,427 80,427" stroke-width="1.1" opacity=".7"/>
        <polygon points="300,554 520,173 80,173" stroke-width="1.1" opacity=".7"/>
      </g>
      <g class="mc-inner" fill="none" stroke="#e86548">
        <circle cx="300" cy="300" r="182" stroke-width="1.2" stroke-dasharray="4 10"/>
        <rect x="172" y="172" width="256" height="256" stroke-width="1" opacity=".6" transform="rotate(45 300 300)"/>
      </g>`;
    hero.prepend(mc);

    const mq = document.createElement("div");
    mq.className = "marquee";
    const item = `<span><em>✦</em> MINECRAFT COMMUNITY <em>✦</em> なまつりマイクラ交流会 <em>✦</em> 11.28 / 12.06 / 12.28 </span>`;
    mq.innerHTML = `<div class="marquee-track">${item.repeat(4)}</div>`;
    hero.after(mq);
  }

  // セクション間の緩やかな波ディバイダー（類似2色のみ）
  document.querySelectorAll(".sec + .sec").forEach((sec, idx) => {
    const wd = document.createElement("div");
    wd.className = "wave-div";
    const c1 = idx % 2 === 0 ? "#c94a7c" : "#e86548";
    const c2 = idx % 2 === 0 ? "#e86548" : "#c94a7c";
    wd.innerHTML = `<svg viewBox="0 0 1200 44" preserveAspectRatio="none">
      <path class="w-a" d="M0,22 Q150,8 300,22 T600,22 T900,22 T1200,22" fill="none" stroke="${c1}" stroke-width="1.8" opacity=".55"/>
      <path class="w-b" d="M0,26 Q150,38 300,26 T600,26 T900,26 T1200,26" fill="none" stroke="${c2}" stroke-width="1.2" opacity=".38"/>
    </svg>`;
    sec.parentNode.insertBefore(wd, sec);
  });

  // 利用規約BOX上下の緩やかな波エッジ（画面最大幅維持・ソリッドカラー）
  const termsBox = $(".terms");
  if (termsBox) {
    const waveSvg = `<svg viewBox="0 0 1200 24" preserveAspectRatio="none">
      <path d="M0,13 Q150,2 300,13 T600,13 T900,13 T1200,13 L1200,24 L0,24 Z" fill="#231931"/>
      <path d="M0,13 Q150,2 300,13 T600,13 T900,13 T1200,13" fill="none" stroke="#c94a7c" stroke-width="1.8"/>
    </svg>`;
    const wt = document.createElement("div");
    wt.className = "terms-wave top";
    wt.innerHTML = waveSvg;
    const wb = document.createElement("div");
    wb.className = "terms-wave bot";
    wb.innerHTML = waveSvg;
    termsBox.prepend(wt);
    termsBox.appendChild(wb);
  }

  // ===== 2. ダウンロード・ページ別機能 =====
  const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB");
  const fmtDate = (d) => new Date(d).toLocaleDateString("ja-JP");

  function pickAsset(release, prio) {
    const assets = release.assets || [];
    for (const ext of prio || []) {
      const a = assets.find((x) => x.name.toLowerCase().endsWith(ext));
      if (a) return a;
    }
    return assets[0] || null;
  }

  async function getReleases(repo) {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100`);
    if (!r.ok) throw new Error(r.status);
    return (await r.json()).filter((x) => !x.draft);
  }

  // 最新版を自動でダウンロード（GitHub APIで最新リリースを取得）
  async function downloadLatest(proj, btn) {
    const old = btn.textContent;
    btn.textContent = "取得中...";
    try {
      const r = await fetch(`https://api.github.com/repos/${proj.repo}/releases/latest`);
      if (!r.ok) throw new Error(r.status);
      const rel = await r.json();
      const a = pickAsset(rel, proj.assetPriority);
      location.href = a ? a.browser_download_url : rel.html_url;
    } catch (e) {
      location.href = `https://github.com/${proj.repo}/releases/latest`;
    }
    btn.textContent = old;
  }

  function projectRow(p, idx, href) {
    return `<div class="project">
      <img data-src="${esc(p.icon || S.logo)}" data-fallback-logo="1" alt="">
      <div class="info">
        <div class="title"><a href="${href}" style="color:inherit">${esc(p.name)}</a><span class="repo">${esc(p.repo)}</span></div>
        <div class="desc">${esc(p.description)}</div>
        <div class="meta"><span>🧩 ${esc(p.loader || "")}</span><a href="https://github.com/${esc(p.repo)}" target="_blank" rel="noopener">GitHub ↗</a></div>
      </div>
      <button class="btn" data-dl="${idx}">⬇ ダウンロード</button>
    </div>`;
  }

  async function versionTable(p, el) {
    el.innerHTML = '<div class="versions-box"><p class="note" style="margin:6px 10px">リリース情報を読み込み中...</p></div>';
    try {
      const rels = await getReleases(p.repo);
      if (!rels.length) {
        el.innerHTML = '<div class="versions-box"><p class="note" style="margin:6px 10px">リリースはまだありません。</p></div>';
        return;
      }
      el.innerHTML = `<div class="versions-box"><table class="versions"><thead><tr><th>バージョン</th><th class="hide">種別</th><th class="hide">公開日</th><th>ファイル</th></tr></thead><tbody>${rels
        .map((r, i) => {
          const files =
            (r.assets || [])
              .map(
                (a) =>
                  `<a class="btn ghost" href="${esc(a.browser_download_url)}">⬇ ${esc(a.name)} <small>(${fmtSize(a.size)})</small></a>`
              )
              .join("") || `<a href="${esc(r.html_url)}" target="_blank">リリースページ</a>`;
          const badge = r.prerelease
            ? '<span class="badge pre">Beta</span>'
            : i === 0
            ? '<span class="badge">最新</span>'
            : '<span class="badge">Release</span>';
          return `<tr><td><b>${esc(r.name || r.tag_name)}</b><div class="note">${esc(r.tag_name)}</div></td><td class="hide">${badge}</td><td class="hide">${fmtDate(r.published_at)}</td><td>${files}</td></tr>`;
        })
        .join("")}</tbody></table></div>`;
    } catch (e) {
      el.innerHTML = `<div class="versions-box"><p class="note" style="margin:6px 10px">リリースを取得できませんでした（リポジトリ未設定 or 非公開 or API制限）。<a href="https://github.com/${esc(p.repo)}/releases" target="_blank">GitHubで見る</a></p></div>`;
    }
  }

  function bindDl(list) {
    document.querySelectorAll("[data-dl]").forEach((b) =>
      b.addEventListener("click", () => downloadLatest(list[b.dataset.dl], b))
    );
  }

  const page = document.body.dataset.page;
  if (page === "home") {
    const today = new Date().toLocaleDateString("sv-SE");
    $("#events").innerHTML = S.events
      .map((e, i) => {
        const st = e.date < today ? ["past", "終了"] : e.date === today ? ["today", "本日開催！"] : ["up", "開催予定"];
        return `<div class="card reveal d${i}"><div class="d">${esc(e.label)}</div><span class="tag ${st[0]}">${st[1]}</span></div>`;
      })
      .join("");
  }
  if (page === "modpack") {
    const p = S.modpack;
    $("#mp-list").innerHTML = projectRow(p, 0, "#versions");
    bindDl([p]);
    versionTable(p, $("#versions"));
  }
  if (page === "mods" || page === "clientmods") {
    const L = page === "mods" ? S.mods : S.clientMods;
    $("#mod-list").innerHTML = L.map((m, i) => projectRow(m, i, `#v${i}`)).join("");
    bindDl(L);
    $("#mod-versions").innerHTML = L.map(
      (m, i) => `<h2 class="reveal" id="v${i}">${esc(m.name)} <small class="note">${esc(m.repo)}</small></h2><div class="reveal" id="vt${i}"></div>`
    ).join("");
    L.forEach((m, i) => versionTable(m, $(`#vt${i}`)));
  }

  // 次回開催までのカウントダウン
  if (page === "home") {
    const box = $("#countdown");
    let built = "";
    const tick = () => {
      const next = S.events
        .map((e) => new Date(e.date + "T00:00:00+09:00"))
        .find((d) => d.getTime() + 864e5 > Date.now());
      if (!next) {
        if (built !== "end") { box.innerHTML = '<span class="cd-label">ご参加ありがとうございました！</span>'; built = "end"; }
        return;
      }
      const diff = next - Date.now();
      if (diff <= 0) {
        if (built !== "today") { box.innerHTML = '<span class="cd-label" style="font-size:1.15rem">🎉 本日開催！サーバーでお待ちしています！</span>'; built = "today"; }
        return;
      }
      if (built !== "timer") {
        box.innerHTML =
          '<span class="cd-label">次回開催まで</span>' +
          ["日", "時間", "分", "秒"].map((l, idx) => `<div class="t"><b data-cd="${idx}">00</b>${l}</div>`).join("");
        built = "timer";
      }
      const nums = [
        Math.floor(diff / 864e5),
        Math.floor(diff / 36e5) % 24,
        Math.floor(diff / 6e4) % 60,
        Math.floor(diff / 1e3) % 60
      ];
      nums.forEach((n, idx) => {
        const el = box.querySelector(`[data-cd="${idx}"]`);
        const s = String(n).padStart(2, "0");
        if (el && el.textContent !== s) el.textContent = s;
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  // ギャラリー（gallery/gallery.json：投稿者・投稿日・メッセージ表示）
  const fmtPostDate = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleDateString("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
  };

  if (page === "gallery" || page === "home") {
    const galEl = $("#gallery");
    const list = page === "home" ? S.gallery.slice(0, 6) : S.gallery;

    // ギャラリーページでは投稿者フィルターを自動生成
    if (page === "gallery" && list.length) {
      const counts = new Map();
      list.forEach((g) => {
        const a = g.author || "不明";
        counts.set(a, (counts.get(a) || 0) + 1);
      });
      if (counts.size > 1) {
        const bar = document.createElement("div");
        bar.className = "gallery-filter reveal";
        bar.innerHTML =
          `<button class="g-tab active" type="button" data-author="all">すべて (${list.length})</button>` +
          Array.from(counts.entries())
            .map(([a, n]) => `<button class="g-tab" type="button" data-author="${esc(a)}">${esc(a)} (${n})</button>`)
            .join("");
        galEl.parentNode.insertBefore(bar, galEl);
        bar.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-author]");
          if (!btn) return;
          bar.querySelectorAll(".g-tab").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          const target = btn.dataset.author;
          galEl.querySelectorAll("figure").forEach((fig) => {
            const item = list[fig.dataset.i];
            fig.hidden = target !== "all" && (item.author || "不明") !== target;
          });
        });
      }
    }

    galEl.innerHTML = list.length
      ? list
          .map((g, i) => {
            const author = g.author || "—";
            const dateStr = fmtPostDate(g.createdAt || g.date);
            const msg = String(g.caption ?? g.message ?? "").trim();
            const altText = msg || `${author}の投稿画像`;
            return `<figure class="reveal d${i % 3}" data-i="${i}">
              <div class="g-inner"><img data-src="${esc(g.src || g.file || g.image || "")}" data-dir="gallery" alt="${esc(altText)}" loading="lazy"></div>
              <figcaption class="g-meta">
                <div class="g-head">
                  <span class="g-author"><small>投稿者</small>${esc(author)}</span>
                  <time class="g-date"><small>投稿日</small>${esc(dateStr)}</time>
                </div>
                <div class="g-msg${msg ? "" : " empty"}"><small>メッセージ</small><span>${msg ? esc(msg) : "なし"}</span></div>
              </figcaption>
            </figure>`;
          })
          .join("")
      : '<p class="note">まだ投稿された画像はありません。</p>';

    // ライトボックス（拡大画像＋投稿者・投稿日・メッセージ＋前後移動）
    const lb = $("#lb");
    if (lb) {
      lb.innerHTML = `
        <button class="lb-nav prev" type="button" aria-label="前の画像">‹</button>
        <div class="lb-box">
          <img alt="">
          <div class="lb-meta">
            <div class="g-head">
              <span class="g-author"></span>
              <time class="g-date"></time>
            </div>
            <div class="g-msg"></div>
          </div>
        </div>
        <button class="lb-nav next" type="button" aria-label="次の画像">›</button>
        <button class="lb-close" type="button" aria-label="閉じる">✕</button>`;

      const li = lb.querySelector("img");
      const lAuthor = lb.querySelector(".g-author");
      const lDate = lb.querySelector(".g-date");
      const lMsg = lb.querySelector(".g-msg");
      let curIdx = 0;

      const visibleIndices = () =>
        Array.from(galEl.querySelectorAll("figure:not([hidden])")).map((f) => Number(f.dataset.i));

      const showLb = (idx) => {
        const g = list[idx];
        if (!g) return;
        curIdx = idx;
        const author = g.author || "—";
        const dateStr = fmtPostDate(g.createdAt || g.date);
        const msg = String(g.caption ?? g.message ?? "").trim();
        li._staticBound = true;
        setSmartImg(li, g.src || g.file || g.image || "", "gallery", false);
        li.alt = msg || `${author}の投稿画像`;
        lAuthor.innerHTML = `<small>投稿者</small>${esc(author)}`;
        lDate.innerHTML = `<small>投稿日</small>${esc(dateStr)}`;
        lMsg.className = "g-msg" + (msg ? "" : " empty");
        lMsg.innerHTML = `<small>メッセージ</small><span>${msg ? esc(msg) : "なし"}</span>`;
        lb.classList.add("on");
      };

      const stepLb = (dir) => {
        const vis = visibleIndices();
        if (!vis.length) return;
        const pos = vis.indexOf(curIdx);
        const nextPos = pos === -1 ? 0 : (pos + dir + vis.length) % vis.length;
        showLb(vis[nextPos]);
      };

      galEl.addEventListener("click", (e) => {
        const f = e.target.closest("figure");
        if (f) showLb(Number(f.dataset.i));
      });
      lb.addEventListener("click", (e) => {
        if (e.target === lb || e.target.closest(".lb-close")) lb.classList.remove("on");
      });
      lb.querySelector(".prev").addEventListener("click", (e) => { e.stopPropagation(); stepLb(-1); });
      lb.querySelector(".next").addEventListener("click", (e) => { e.stopPropagation(); stepLb(1); });
      addEventListener("keydown", (e) => {
        if (!lb.classList.contains("on")) return;
        if (e.key === "Escape") lb.classList.remove("on");
        if (e.key === "ArrowLeft") stepLb(-1);
        if (e.key === "ArrowRight") stepLb(1);
      });
    }
  }

  // 参加者SNS（3色パレット内で統一）
  const SNS = {
    youtube: "YouTube",
    x: "X",
    twitter: "X",
    instagram: "Instagram",
    tiktok: "TikTok",
    twitch: "Twitch",
    niconico: "niconico",
    discord: "Discord",
    bluesky: "Bluesky",
    misskey: "Misskey",
    github: "GitHub",
    other: "Link"
  };
  // YouTube / X のURLからチャンネルアイコンを自動取得するURLを生成
  function autoSocialIcon(links) {
    for (const l of links || []) {
      const u = String(l.url || "");
      const ytHandle = u.match(/youtube\.com\/@([^/?#]+)/i);
      if (ytHandle) return `https://unavatar.io/youtube/${ytHandle[1]}?fallback=false`;
      const ytChan = u.match(/youtube\.com\/channel\/([^/?#]+)/i);
      if (ytChan) return `https://unavatar.io/youtube/${ytChan[1]}?fallback=false`;
      const xHandle = u.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})(?:[/?#]|$)/i);
      if (xHandle) return `https://unavatar.io/x/${xHandle[1]}?fallback=false`;
    }
    return "";
  }

  if (page === "sns") {
    $("#sns").innerHTML = S.sns
      .map((c, i) => {
        const socialIcon = autoSocialIcon(c.links);
        const primaryIcon = c.icon || socialIcon || S.logo;
        return `<div class="card creator reveal d${i % 3}"><img data-src="${esc(primaryIcon)}" data-social-icon="${esc(socialIcon)}" data-fallback-logo="1" referrerpolicy="no-referrer" alt="${esc(c.name)}"><div><b>${esc(c.name)}</b>${
          c.note ? `<span class="tag">${esc(c.note)}</span>` : ""
        }<div class="sl">${(c.links || [])
          .map((l) => `<a class="chip" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || SNS[l.type] || SNS.other)}</a>`)
          .join("")}</div></div></div>`;
      })
      .join("");
  }

  // 参加者専用 使い方ガイド（ワンクリックコピー＆絞り込み）
  if (page === "guide") {
    const copyText = async (txt) => {
      try {
        await navigator.clipboard.writeText(txt);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
    };

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy]");
      if (!btn) return;
      const cmd = btn.dataset.copy;
      copyText(cmd);
      const row = btn.closest(".cmd-row");
      const cBtn = row ? row.querySelector(".copy-btn") : btn;
      if (cBtn) {
        const orig = cBtn.dataset.orig || cBtn.textContent;
        cBtn.dataset.orig = orig;
        cBtn.textContent = "✓ コピー済み";
        cBtn.classList.add("done");
        clearTimeout(cBtn._tm);
        cBtn._tm = setTimeout(() => {
          cBtn.textContent = orig;
          cBtn.classList.remove("done");
        }, 1500);
      }
    });

    const tabs = document.querySelectorAll(".g-tab[data-cat]");
    const search = $("#guide-search");
    let curCat = "all";

    const applyFilter = () => {
      const q = (search ? search.value : "").trim().toLowerCase();
      document.querySelectorAll(".cmd-sec").forEach((sec) => {
        const catOk = curCat === "all" || sec.dataset.cat === curCat;
        let visCount = 0;
        sec.querySelectorAll(".cmd-row").forEach((row) => {
          const match = catOk && (!q || row.textContent.toLowerCase().includes(q));
          row.hidden = !match;
          if (match) visCount++;
        });
        sec.hidden = visCount === 0;
      });
    };

    tabs.forEach((t) =>
      t.addEventListener("click", () => {
        tabs.forEach((x) => x.classList.remove("active"));
        t.classList.add("active");
        curCat = t.dataset.cat;
        applyFilter();
      })
    );
    if (search) search.addEventListener("input", applyFilter);
  }

  // ===== 3. スクロール表示監視 =====
  const onScroll = () => hd && hd.classList.toggle("s", scrollY > 20);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const io = new IntersectionObserver(
    (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
    { threshold: 0.1 }
  );
  const observeAll = () => document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));

  // ===== 4. 緩やかで上品な波打ちBOXエンジン（ソリッド塗り＆枠線） =====
  const WAVY_SEL = ".card, .step, .project, .warn, .countdown .t, .members, .versions-box, .gallery figure, .guide-box";
  const wavyItems = new Set();
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function wavyRRectPath(w, h, r, amp, wl, phase) {
    const pad = amp + 2.5;
    const x0 = pad, y0 = pad;
    const rw = Math.max(20, w - pad * 2), rh = Math.max(20, h - pad * 2);
    const rc = Math.min(r, rw / 2, rh / 2);
    const top = rw - 2 * rc, side = rh - 2 * rc, arc = 0.5 * Math.PI * rc;
    const P = 2 * top + 2 * side + 4 * arc;
    const nWaves = Math.max(3, Math.round(P / wl));
    const steps = nWaves * 12;
    const segs = [top, arc, side, arc, top, arc, side, arc];
    let out = "";
    for (let i = 0; i <= steps; i++) {
      let s = (i / steps) * P, seg = 0;
      while (seg < 7 && s > segs[seg]) { s -= segs[seg]; seg++; }
      let px, py, nx, ny;
      if (seg === 0) { px = x0 + rc + s; py = y0; nx = 0; ny = -1; }
      else if (seg === 1) { const a = -Math.PI / 2 + s / rc; nx = Math.cos(a); ny = Math.sin(a); px = x0 + rw - rc + nx * rc; py = y0 + rc + ny * rc; }
      else if (seg === 2) { px = x0 + rw; py = y0 + rc + s; nx = 1; ny = 0; }
      else if (seg === 3) { const a = s / rc; nx = Math.cos(a); ny = Math.sin(a); px = x0 + rw - rc + nx * rc; py = y0 + rh - rc + ny * rc; }
      else if (seg === 4) { px = x0 + rw - rc - s; py = y0 + rh; nx = 0; ny = 1; }
      else if (seg === 5) { const a = Math.PI / 2 + s / rc; nx = Math.cos(a); ny = Math.sin(a); px = x0 + rc + nx * rc; py = y0 + rh - rc + ny * rc; }
      else if (seg === 6) { px = x0; py = y0 + rh - rc - s; nx = -1; ny = 0; }
      else { const a = Math.PI + s / rc; nx = Math.cos(a); ny = Math.sin(a); px = x0 + rc + nx * rc; py = y0 + rc + ny * rc; }
      const wv = amp * Math.sin((2 * Math.PI * nWaves * i) / steps + phase);
      out += (i === 0 ? "M" : "L") + (px + nx * wv).toFixed(1) + "," + (py + ny * wv).toFixed(1);
    }
    return out + "Z";
  }

  function renderWavyItem(it) {
    if (it.w < 16 || it.h < 16) return;
    // 長い波長(140px前後) × 小さな振幅(2.4px前後) でゆったり緩やかな波にする
    const amp = it.small ? 1.7 : it.hover ? 3.3 : 2.4;
    const wl = it.small ? 72 : 140;
    const r = it.small ? 16 : 24;
    it.path.setAttribute("d", wavyRRectPath(it.w, it.h, r, amp, wl, it.phase));
  }

  const ro = new ResizeObserver((entries) => {
    for (const en of entries) {
      const it = en.target._wavy;
      if (!it) continue;
      it.w = en.target.offsetWidth + 10;
      it.h = en.target.offsetHeight + 10;
      it.svg.setAttribute("viewBox", `0 0 ${it.w} ${it.h}`);
      renderWavyItem(it);
    }
  });

  const visIO = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.target._wavy) en.target._wavy.vis = en.isIntersecting;
  });

  function bindWavyBoxes() {
    document.querySelectorAll(WAVY_SEL).forEach((el) => {
      if (el._wavy) return;
      const isWarn = el.classList.contains("warn");
      const isSmall = el.classList.contains("t");
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "wbox");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("fill", isWarn ? "rgba(51, 36, 71, 0.94)" : "rgba(35, 25, 49, 0.92)");
      path.setAttribute("stroke", isWarn ? "#e86548" : "#c94a7c");
      path.setAttribute("stroke-width", isSmall ? "1.6" : "1.8");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
      el.prepend(svg);

      const it = {
        el, svg, path,
        w: el.offsetWidth + 10,
        h: el.offsetHeight + 10,
        small: isSmall,
        hover: false,
        vis: true,
        phase: Math.random() * Math.PI * 2
      };
      el._wavy = it;
      svg.setAttribute("viewBox", `0 0 ${it.w} ${it.h}`);
      renderWavyItem(it);
      el.addEventListener("mouseenter", () => { it.hover = true; });
      el.addEventListener("mouseleave", () => { it.hover = false; });
      ro.observe(el);
      visIO.observe(el);
      wavyItems.add(it);
    });
  }

  observeAll();
  bindSmartImages();
  bindWavyBoxes();
  new MutationObserver(() => { observeAll(); bindSmartImages(); bindWavyBoxes(); }).observe(document.body, { childList: true, subtree: true });

  if (!reduceMotion) {
    let last = 0;
    const animateWaves = (t) => {
      if (t - last > 42) {
        last = t;
        for (const it of wavyItems) {
          if (!it.vis) continue;
          it.phase += it.hover ? 0.032 : 0.012;
          renderWavyItem(it);
        }
      }
      requestAnimationFrame(animateWaves);
    };
    requestAnimationFrame(animateWaves);
  }

  // ===== 5. 控えめで上品な灯りパーティクル（類似2色のみ） =====
  if (!reduceMotion) {
    const cv = document.createElement("canvas");
    cv.id = "fx-canvas";
    document.body.prepend(cv);
    const ctx = cv.getContext("2d");
    let W = 0, H = 0;
    const resize = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
    addEventListener("resize", resize, { passive: true });
    resize();

    const colors = ["#e86548", "#c94a7c"];
    const parts = Array.from({ length: 20 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1.4 + Math.random() * 2.2,
      vy: -0.18 - Math.random() * 0.35,
      sw: Math.random() * Math.PI * 2,
      c: colors[(Math.random() * colors.length) | 0]
    }));

    const loop = () => {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.sw += 0.018;
        p.x += Math.sin(p.sw) * 0.25;
        p.y += p.vy;
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        ctx.globalAlpha = 0.18 + 0.22 * Math.sin(p.sw);
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
})();
