/**
 * linao 的小窝 · 后端
 *
 * 一个 Worker 管三件事：
 *   1) 留言板（匿名）
 *   2) 相册（站长上传 / 删除）
 *   3) 首页名言（公开读；任何人可以直接加一句，不用登录）
 *
 * 绑定：
 *   KV     GUESTBOOK   所有数据
 *   Secret ADMIN_TOKEN 站长口令（删留言 / 删照片 / 删名言）
 *
 * 接口：
 *   GET    /api/messages?limit=60
 *   POST   /api/messages              { name, text, mood, hp }
 *   DELETE /api/messages/<id>         X-Admin-Token
 *
 *   GET    /api/photos?limit=100      带 X-Owner 时返回 mine 标记
 *   GET    /api/photos/<id>/raw
 *   POST   /api/photos                multipart；表单里的 owner 用来标记归属（无需口令）
 *   DELETE /api/photos/<id>           带 X-Owner 只能删自己传的；X-Admin-Token 可删任意
 *
 *   GET    /api/quotes?limit=100      公开
 *   POST   /api/quotes                公开，{ text, author? }，按 IP 限流
 *   DELETE /api/quotes/<id>           X-Admin-Token
 *
 *   GET    /api/health
 */

const MAX_NAME = 24;
const MAX_TEXT = 500;
const MAX_LINKS = 1;
const RATE_WINDOW = 300;          // 秒
const RATE_LIMIT = 5;             // 每个 IP 每窗口最多几条留言
const MOODS = ["🌿", "☁️", "🌊", "🍃", "✨", "🐾", "🌙", "🍵"];

const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_TITLE = 60;
const MAX_CAPTION = 200;
const MAX_TAG = 16;

const QUOTE_TEXT_MIN = 4;
const QUOTE_TEXT_MAX = 60;
const QUOTE_AUTHOR_MAX = 16;
const QUOTE_RATE_LIMIT = 6;       // 每个 IP 每小时最多加几句
const QUOTE_RATE_WINDOW = 3600;

const DEFAULT_QUOTES = [
  // 站点自己的那句，留着当开场
  { text: "晨光不问赶路人，时光不负有心人。", author: "微光" },

  // 中国古典
  { text: "路漫漫其修远兮，吾将上下而求索。", author: "屈原《离骚》" },
  { text: "千里之行，始于足下。", author: "老子《道德经》" },
  { text: "长风破浪会有时，直挂云帆济沧海。", author: "李白《行路难》" },
  { text: "纸上得来终觉浅，绝知此事要躬行。", author: "陆游《冬夜读书示子聿》" },
  { text: "山重水复疑无路，柳暗花明又一村。", author: "陆游《游山西村》" },
  { text: "问渠那得清如许，为有源头活水来。", author: "朱熹《观书有感》" },
  { text: "天行健，君子以自强不息。", author: "《周易》" },
  { text: "人生如逆旅，我亦是行人。", author: "苏轼《临江仙》" },
  { text: "不积跬步，无以至千里。", author: "荀子《劝学》" },

  // 外国
  { text: "未经省察的人生不值得过。", author: "苏格拉底" },
  { text: "如果冬天来了，春天还会远吗？", author: "雪莱《西风颂》" },
  { text: "我们都在阴沟里，但仍有人仰望星空。", author: "王尔德" },
  { text: "想象力比知识更重要。", author: "爱因斯坦" },
  { text: "天空没有留下鸟的痕迹，但我已飞过。", author: "泰戈尔《飞鸟集》" },
  { text: "书籍是人类进步的阶梯。", author: "高尔基" },
  { text: "人不能两次踏进同一条河流。", author: "赫拉克利特" }
];

/* ---------------- 工具 ---------------- */
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token, X-Owner",
    "Access-Control-Max-Age": "86400"
  };
}

function json(data, status, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }, extra || {})
  });
}

function clean(str, max) {
  if (typeof str !== "string") return "";
  return str
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

function countLinks(text) {
  const m = text.match(/https?:\/\//gi);
  return m ? m.length : 0;
}

function makeId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return String(Date.now()).padStart(13, "0") + "-" + rand;
}

function isAdmin(request, env) {
  const token = request.headers.get("X-Admin-Token") || "";
  return !!(env.ADMIN_TOKEN && token === env.ADMIN_TOKEN);
}

/* 每个访客在浏览器里存一个随机 owner id，用来标记"这张是我传的"。
   服务端只比对，不回传别人的 owner；列表里只给 mine:true/false。 */
function ownerOf(request) {
  const v = request.headers.get("X-Owner") || "";
  return /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : "";
}
function cleanOwner(v) {
  const s = String(v || "").trim();
  return /^[A-Za-z0-9_-]{16,64}$/.test(s) ? s : "";
}

/* ---------------- 默认名言 ---------------- */
// 种子 id 用「0 开头」的定长编号，保证排序时排在用户投稿（时间戳 id）前面
function seedId(i) {
  return String(i).padStart(4, "0") + "-seed";
}

async function ensureQuotes(env) {
  const listed = await env.GUESTBOOK.list({ prefix: "quote:", limit: 1 });
  if (listed.keys.length) return false;
  for (let i = 0; i < DEFAULT_QUOTES.length; i++) {
    const q = DEFAULT_QUOTES[i];
    await env.GUESTBOOK.put("quote:" + seedId(i), JSON.stringify({
      id: seedId(i),
      text: q.text,
      author: q.author,
      at: 0
    }));
  }
  return true;
}

// 把缺的默认名言补进去（可重复调用，不会覆盖已有的）
async function seedMissing(env) {
  let added = 0;
  for (let i = 0; i < DEFAULT_QUOTES.length; i++) {
    const id = seedId(i);
    const exists = await env.GUESTBOOK.get("quote:" + id, "json");
    if (exists) continue;
    const q = DEFAULT_QUOTES[i];
    await env.GUESTBOOK.put("quote:" + id, JSON.stringify({
      id: id,
      text: q.text,
      author: q.author,
      at: 0
    }));
    added++;
  }
  return added;
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders();
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (path === "/api/health") {
        return json({ ok: true, kv: !!env.GUESTBOOK, admin: !!env.ADMIN_TOKEN }, 200, cors);
      }

      /* ================= 名言 ================= */
      if (path === "/api/quotes" && method === "GET") {
        await ensureQuotes(env);
        const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100", 10) || 100, 1), 200);
        const listed = await env.GUESTBOOK.list({ prefix: "quote:", limit: 1000 });
        // 老的（种子）在前，后来加的往后排，首页从第一句开始轮播
        const keys = listed.keys.map(function (k) { return k.name; }).sort().slice(0, limit);
        const items = await Promise.all(keys.map(function (k) { return env.GUESTBOOK.get(k, "json"); }));
        return json({ ok: true, total: items.filter(Boolean).length, quotes: items.filter(Boolean) }, 200, cors);
      }

      // 站长专用：把缺的默认名言补齐（重复调用安全）
      if (path === "/api/quotes/seed" && method === "POST") {
        if (!isAdmin(request, env)) return json({ ok: false, error: "forbidden" }, 403, cors);
        const added = await seedMissing(env);
        return json({ ok: true, added: added, totalDefaults: DEFAULT_QUOTES.length }, 200, cors);
      }

      if (path === "/api/quotes" && method === "POST") {
        let body;
        try { body = await request.json(); } catch (e) {
          return json({ ok: false, error: "bad_json" }, 400, cors);
        }

        const text = clean(body.text, QUOTE_TEXT_MAX);
        const author = clean(body.author, QUOTE_AUTHOR_MAX) || "佚名";

        if (text.length < QUOTE_TEXT_MIN) {
          return json({ ok: false, error: "too_short", message: "太短啦，至少 4 个字" }, 400, cors);
        }
        if (countLinks(text) > 0) {
          return json({ ok: false, error: "no_links", message: "名言里就别放链接了吧" }, 400, cors);
        }

        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rlKey = "qrl:" + ip;
        const used = parseInt((await env.GUESTBOOK.get(rlKey)) || "0", 10);
        if (used >= QUOTE_RATE_LIMIT) {
          return json({ ok: false, error: "rate_limited", message: "已经加了不少了，歇一会儿再来～" }, 429, cors);
        }
        await env.GUESTBOOK.put(rlKey, String(used + 1), { expirationTtl: QUOTE_RATE_WINDOW });

        const id = makeId();
        const record = { id: id, text: text, author: author, at: Date.now() };
        await env.GUESTBOOK.put("quote:" + id, JSON.stringify(record));
        return json({ ok: true, quote: record }, 201, cors);
      }

      const quoteMatch = path.match(/^\/api\/quotes\/([^/]+)$/);      if (quoteMatch && method === "DELETE") {
        if (!isAdmin(request, env)) return json({ ok: false, error: "forbidden" }, 403, cors);
        await env.GUESTBOOK.delete("quote:" + quoteMatch[1]);
        return json({ ok: true, deleted: quoteMatch[1] }, 200, cors);
      }

      /* ================= 留言板 ================= */
      if (path === "/api/messages" && method === "GET") {
        const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 1), 100);
        const listed = await env.GUESTBOOK.list({ prefix: "msg:", limit: 1000 });
        const keys = listed.keys.map(function (k) { return k.name; }).sort().reverse().slice(0, limit);
        const items = await Promise.all(keys.map(function (key) { return env.GUESTBOOK.get(key, "json"); }));
        return json({ ok: true, total: listed.keys.length, messages: items.filter(Boolean) }, 200, cors);
      }

      if (path === "/api/messages" && method === "POST") {
        let body;
        try { body = await request.json(); } catch (e) {
          return json({ ok: false, error: "bad_json", message: "内容读不出来，刷新再试一次？" }, 400, cors);
        }
        if (body.hp) return json({ ok: false, error: "spam" }, 400, cors);

        const name = clean(body.name, MAX_NAME) || "路过的人";
        const text = clean(body.text, MAX_TEXT);
        const mood = MOODS.indexOf(body.mood) >= 0 ? body.mood : "🌿";

        if (!text) return json({ ok: false, error: "empty", message: "还没写字呢～" }, 400, cors);
        if (countLinks(text) > MAX_LINKS) {
          return json({ ok: false, error: "too_many_links", message: "链接太多了，最多放一个哦" }, 400, cors);
        }

        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rlKey = "rl:" + ip;
        const used = parseInt((await env.GUESTBOOK.get(rlKey)) || "0", 10);
        if (used >= RATE_LIMIT) {
          return json({ ok: false, error: "rate_limited", message: "说得太快啦，歇五分钟再来～" }, 429, cors);
        }
        await env.GUESTBOOK.put(rlKey, String(used + 1), { expirationTtl: RATE_WINDOW });

        const id = makeId();
        const record = { id: id, name: name, text: text, mood: mood, at: Date.now() };
        await env.GUESTBOOK.put("msg:" + id, JSON.stringify(record));
        return json({ ok: true, message: record }, 201, cors);
      }

      if (path.indexOf("/api/messages/") === 0 && method === "DELETE") {
        if (!isAdmin(request, env)) return json({ ok: false, error: "forbidden" }, 403, cors);
        await env.GUESTBOOK.delete("msg:" + path.replace("/api/messages/", ""));
        return json({ ok: true }, 200, cors);
      }

      /* ================= 相册 ================= */
      if (path === "/api/photos" && method === "GET") {
        const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100", 10) || 100, 1), 200);
        const owner = ownerOf(request) || cleanOwner(url.searchParams.get("owner"));
        const listed = await env.GUESTBOOK.list({ prefix: "photo:", limit: 1000 });
        const keys = listed.keys.map(function (k) { return k.name; }).sort().reverse().slice(0, limit);
        const items = await Promise.all(keys.map(function (key) { return env.GUESTBOOK.get(key, "json"); }));
        const photos = items.filter(Boolean).map(function (p) {
          p.url = "/api/photos/" + p.id + "/raw";
          p.mine = !!(owner && p.owner === owner);
          delete p.owner;
          return p;
        });
        return json({ ok: true, total: photos.length, photos: photos, admin: isAdmin(request, env) }, 200, cors);
      }

      if (path === "/api/photos" && method === "POST") {
        let form;
        try { form = await request.formData(); } catch (e) {
          return json({ ok: false, error: "bad_form", message: "上传格式不对" }, 400, cors);
        }
        // 站长可以不带 owner；普通访客必须带，用来标记归属
        const admin = isAdmin(request, env);
        const owner = cleanOwner(form.get("owner")) || ownerOf(request);
        if (!admin && !owner) {
          return json({ ok: false, error: "no_owner", message: "浏览器标识丢了，刷新一下再传" }, 400, cors);
        }
        const file = form.get("file");
        if (!file || typeof file === "string") {
          return json({ ok: false, error: "no_file", message: "没收到图片文件" }, 400, cors);
        }
        const type = file.type || "image/jpeg";
        if (PHOTO_TYPES.indexOf(type) < 0) {
          return json({ ok: false, error: "bad_type", message: "只支持 jpg / png / webp / gif" }, 400, cors);
        }
        const buf = await file.arrayBuffer();
        if (buf.byteLength > MAX_PHOTO_BYTES) {
          return json({ ok: false, error: "too_large", message: "图片太大了，压一下再传（上限 6 MB）" }, 400, cors);
        }
        const id = makeId();
        const meta = {
          id: id,
          title: clean(form.get("title"), MAX_TITLE) || "未命名",
          caption: clean(form.get("caption"), MAX_CAPTION),
          tag: clean(form.get("tag"), MAX_TAG) || "随手拍",
          type: type,
          size: buf.byteLength,
          at: Date.now(),
          owner: owner || ""
        };
        await env.GUESTBOOK.put("blob:" + id, buf);
        await env.GUESTBOOK.put("photo:" + id, JSON.stringify(meta));
        meta.url = "/api/photos/" + id + "/raw";
        meta.mine = true;
        delete meta.owner;
        return json({ ok: true, photo: meta }, 201, cors);
      }

      const rawMatch = path.match(/^\/api\/photos\/([^/]+)\/raw$/);
      if (rawMatch && method === "GET") {
        const id = rawMatch[1];
        const meta = await env.GUESTBOOK.get("photo:" + id, "json");
        if (!meta) return new Response("not found", { status: 404, headers: cors });
        const blob = await env.GUESTBOOK.get("blob:" + id, "arrayBuffer");
        if (!blob) return new Response("not found", { status: 404, headers: cors });
        return new Response(blob, {
          status: 200,
          headers: Object.assign({
            "Content-Type": meta.type || "image/jpeg",
            "Cache-Control": "public, max-age=31536000, immutable",
            "Content-Length": String(blob.byteLength),
            "ETag": '"' + id + '"'
          }, cors)
        });
      }

      const photoMatch = path.match(/^\/api\/photos\/([^/]+)$/);
      if (photoMatch && method === "DELETE") {
        const id = photoMatch[1];
        const meta = await env.GUESTBOOK.get("photo:" + id, "json");
        if (!meta) return json({ ok: true, deleted: id }, 200, cors);
        const admin = isAdmin(request, env);
        const owner = ownerOf(request) || cleanOwner(url.searchParams.get("owner"));
        if (!admin && !(owner && meta.owner === owner)) {
          return json({ ok: false, error: "forbidden", message: "只能删自己传的照片" }, 403, cors);
        }
        await env.GUESTBOOK.delete("blob:" + id);
        await env.GUESTBOOK.delete("photo:" + id);
        return json({ ok: true, deleted: id }, 200, cors);
      }

      return json({ ok: false, error: "not_found", hint: "/api/messages · /api/photos · /api/quotes" }, 404, cors);
    } catch (err) {
      return json({ ok: false, error: "server_error", detail: String((err && err.message) || err) }, 500, cors);
    }
  }
};
