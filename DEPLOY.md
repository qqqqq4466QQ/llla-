# 部署与改动约定（改这个站之前先读这页）

## 链路

```
本地 D:\ds22\repo-llla   ──git push──▶  GitHub qqqqq4466QQ/llla-  ──自动构建──▶  Cloudflare
                                                                              ├─ https://lilinaonb.dpdns.org/
                                                                              └─ https://llla.ningfu334.workers.dev/
```

**唯一源**：`D:\ds22\repo-llla`（这个目录有 `.git`，remote 指向 `qqqqq4466QQ/llla-`）。
`D:\ds22\blog-linao` 只是一份本地拷贝/预览用，**改它不会上线**。

## 改动流程（照抄）

```powershell
$git = "D:\ds22\tools\mingit\cmd\git.exe"

# 1. 改文件（只改 repo-llla 里的）
# 2. 看差异
& $git -C D:\ds22\repo-llla --no-pager diff --stat

# 3. 提交（提交信息用中文 conventional：feat/fix/chore(scope): 说明）
& $git -C D:\ds22\repo-llla add -A
& $git -C D:\ds22\repo-llla -c user.name="linao" -c user.email="qqqqq4466QQ@users.noreply.github.com" `
    commit -m "feat(cover): 说明改了什么"

# 4. 推送（token 从 gh 取，不外泄）
$env:HTTPS_PROXY="http://127.0.0.1:7897"; $env:HTTP_PROXY="http://127.0.0.1:7897"
$env:GH_CONFIG_DIR="D:\ds22\tools\ghconfig"
$token = (& "D:\ds22\tools\gh\bin\gh.exe" auth token).Trim()
& $git -C D:\ds22\repo-llla push "https://x-access-token:$token@github.com/qqqqq4466QQ/llla-.git" main

# 5. 等 40~90 秒，然后必须验证线上（带随机参数绕 CDN）
$cb = [guid]::NewGuid().ToString('N')
(Invoke-WebRequest -UseBasicParsing "https://lilinaonb.dpdns.org/?cb=$cb").Content -match '想验证的字符串'
(Invoke-WebRequest -UseBasicParsing "https://lilinaonb.dpdns.org/assets/gtext.css?cb=$cb").Content -match '#2952c8'
```

## 本地预览（可选）

```powershell
# 静态服务器（端口 8123），然后开 http://127.0.0.1:8123/
Start-Process -FilePath "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" `
  -ArgumentList "-m","http.server","8123","--bind","127.0.0.1" -WorkingDirectory "D:\ds22\repo-llla" -WindowStyle Hidden
```

页面参数：无。加载页（`.ldr`）和星空（`#sky` / three.js）已于 2026-12-11 下线，首页只剩封面卡片，ENTER 跳 `./posts/`（`index.html` 里 `ENTER_TO` 一行改目的地）。

## 已知坑

| 现象 | 原因 |
|---|---|
| 改完线上没变 | 改的是 `blog-linao` 拷贝，或者根本没 push |
| `git status` 说 `ahead of origin/main by N commits` | 以前是用 `git push https://x-access-token:...` 显式推送的，本地 remote-tracking ref 一直没更新，**N 是假象，不代表没上线** |
| 推送时 stderr 出现 `fatal: 对路径 ...system-commandline-sentinel-files 的访问被拒绝` | 沙箱噪音，看最后一行 `xxxx..yyyy main -> main` 才是结果 |
| 无头截图卡住不返回 | 页面有 WebGL 的页面（`/lab/`），别加 `--disable-gpu` |

## 样式入口

- 渐变字工具：`assets/gtext.css`（`--gt-gradient` / `--gt-body` / `--gt-speed` / `--gt-scale`；`--gt-scale` 越小，一句标题里的色阶跨度越宽）
- 首页 `index.html`：**空白画布**（2026-12-11 清空，重新设计从零开始）
- 内页：`/posts/` `/gallery/` `/guestbook/` `/lab/` 仍在，各自的星空走 `assets/bg.css` + `assets/bg.js`
- 已删除：黄底加载页、首页星空、封面卡片、`assets/bg-arch.jpg`、`assets/cover.jpg`（历史版本在 git，`8a6b2ee` 及之前）
