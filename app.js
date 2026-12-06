// ===== コピー・開発者ツール対策（抑止目的） =====
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || ((e.ctrlKey || e.metaKey) && ["u", "s"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "u"].includes(k))) e.preventDefault();
});
document.addEventListener("dragstart", (e) => e.target.tagName === "IMG" && e.preventDefault());

(async () => {
const S = window.SITE;
try {
  Object.assign(S, await (await fetch("data/github.json")).json());
  S.sns = (await (await fetch("data/sns.json")).json()).members;
} catch (e) { console.warn("json load failed"); S.mods = S.mods || []; S.clientMods = S.clientMods || []; S.sns = S.sns || []; }
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// 共通：ロゴ反映
document.querySelectorAll("[data-logo]").forEach((i) => (i.src = S.logo));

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
    <img src="${esc(S.logo)}" alt="">
    <div class="info">
      <div class="title"><a href="${href}" style="color:inherit">${esc(p.name)}</a><span class="repo">${esc(p.repo)}</span></div>
      <div class="desc">${esc(p.description)}</div>
      <div class="meta"><span>🧩 ${esc(p.loader || "")}</span><a href="https://github.com/${esc(p.repo)}" target="_blank" rel="noopener">GitHub</a></div>
    </div>
    <button class="btn" data-dl="${idx}">⬇ ダウンロード</button>
  </div>`;
}

async function versionTable(p, el) {
  el.innerHTML = '<p class="note">リリース情報を読み込み中...</p>';
  try {
    const rels = await getReleases(p.repo);
    if (!rels.length) { el.innerHTML = '<p class="note">リリースはまだありません。</p>'; return; }
    el.innerHTML = `<table class="versions"><thead><tr><th>バージョン</th><th class="hide">種別</th><th class="hide">公開日</th><th>ファイル</th></tr></thead><tbody>${rels
      .map((r, i) => {
        const files = (r.assets || []).map((a) => `<a class="btn ghost" style="padding:5px 12px;margin:2px" href="${esc(a.browser_download_url)}">⬇ ${esc(a.name)} <small>(${fmtSize(a.size)})</small></a>`).join("") || `<a href="${esc(r.html_url)}" target="_blank">リリースページ</a>`;
        const badge = r.prerelease ? '<span class="badge pre">Beta</span>' : i === 0 ? '<span class="badge">最新</span>' : '<span class="badge">Release</span>';
        return `<tr><td><b>${esc(r.name || r.tag_name)}</b><div class="note">${esc(r.tag_name)}</div></td><td class="hide">${badge}</td><td class="hide">${fmtDate(r.published_at)}</td><td>${files}</td></tr>`;
      })
      .join("")}</tbody></table>`;
  } catch (e) {
    el.innerHTML = `<p class="note">リリースを取得できませんでした（リポジトリ未設定 or 非公開 or API制限）。<a href="https://github.com/${esc(p.repo)}/releases" target="_blank">GitHubで見る</a></p>`;
  }
}

function bindDl(list) {
  document.querySelectorAll("[data-dl]").forEach((b) => b.addEventListener("click", () => downloadLatest(list[b.dataset.dl], b)));
}

// ページ別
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
  $("#mod-versions").innerHTML = L.map((m, i) => `<h2 class="reveal" id="v${i}">${esc(m.name)} <small class="note">${esc(m.repo)}</small></h2><div class="reveal" id="vt${i}"></div>`).join("");
  L.forEach((m, i) => versionTable(m, $(`#vt${i}`)));
}

// ===== モダン演出 =====
const hd = document.getElementById("hd");
const onScroll = () => hd.classList.toggle("s", scrollY > 20);
addEventListener("scroll", onScroll, { passive: true }); onScroll();

const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
const observeAll = () => document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
observeAll();
new MutationObserver(observeAll).observe(document.body, { childList: true, subtree: true });

// 次回開催までのカウントダウン
if (page === "home") {
  const box = $("#countdown");
  const tick = () => {
    const next = S.events.map((e) => new Date(e.date + "T00:00:00+09:00")).find((d) => d.getTime() + 864e5 > Date.now());
    if (!next) { box.innerHTML = "<span>ご参加ありがとうございました！</span>"; return; }
    const diff = next - Date.now();
    if (diff <= 0) { box.innerHTML = "<b style='font-size:1.4rem;color:#fff'>🎉 本日開催！</b>"; return; }
    const v = [["日", Math.floor(diff / 864e5)], ["時間", Math.floor(diff / 36e5) % 24], ["分", Math.floor(diff / 6e4) % 60], ["秒", Math.floor(diff / 1e3) % 60]];
    box.innerHTML = "<span>次回開催まで</span>" + v.map(([l, n]) => `<div class="t"><b>${String(n).padStart(2, "0")}</b>${l}</div>`).join("");
  };
  tick(); setInterval(tick, 1000);
}
// ギャラリー
if (page === "gallery" || page === "home") {
  $("#gallery").innerHTML = S.gallery.map((g, i) => `<figure class="reveal d${i % 3}" data-i="${i}"><img src="${esc(g.src)}" alt="${esc(g.caption)}" loading="lazy"><figcaption>${esc(g.caption)}</figcaption></figure>`).join("");
  const lb = $("#lb"), li = lb.querySelector("img");
  $("#gallery").addEventListener("click", (e) => { const f = e.target.closest("figure"); if (f) { li.src = S.gallery[f.dataset.i].src; lb.classList.add("on"); } });
  lb.addEventListener("click", () => lb.classList.remove("on"));
  addEventListener("keydown", (e) => e.key === "Escape" && lb.classList.remove("on"));
}
// 参加者SNS
const SNS = { youtube: ["YouTube", "#ff4b4b"], x: ["X", "#ffffff"], twitter: ["X", "#ffffff"], instagram: ["Instagram", "#ff6ab8"], tiktok: ["TikTok", "#3df0e8"], twitch: ["Twitch", "#a970ff"], niconico: ["niconico", "#cfcfcf"], discord: ["Discord", "#7b8cff"], bluesky: ["Bluesky", "#4aa3ff"], misskey: ["Misskey", "#9be15d"], github: ["GitHub", "#cfcfcf"], other: ["Link", "#ff9ad9"] };
if (page === "sns") {
  $("#sns").innerHTML = S.sns.map((c, i) => `<div class="card creator reveal d${i % 3}"><img src="${esc(c.icon || S.logo)}" alt=""><div><b>${esc(c.name)}</b>${c.note ? `<span class="tag">${esc(c.note)}</span>` : ""}<div class="sl">${(c.links || []).map((l) => { const p = SNS[l.type] || SNS.other; return `<a class="chip" style="--c:${p[1]}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || p[0])}</a>`; }).join("")}</div></div></div>`).join("");
}
})();