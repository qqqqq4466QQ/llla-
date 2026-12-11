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
# 静态服务器（端口 8123），然后开 http://127.0.0.1:8123/?intro=skip
Start-Process -FilePath "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" `
  -ArgumentList "-m","http.server","8123","--bind","127.0.0.1" -WorkingDirectory "D:\ds22\repo-llla" -WindowStyle Hidden
```

页面参数：`?intro=skip` 跳过加载动画；`?intro=freeze&t=1.2` 把加载页定格在第 1.2 秒。

## 已知坑

| 现象 | 原因 |
|---|---|
| 改完线上没变 | 改的是 `blog-linao` 拷贝，或者根本没 push |
| `git status` 说 `ahead of origin/main by N commits` | 以前是用 `git push https://x-access-token:...` 显式推送的，本地 remote-tracking ref 一直没更新，**N 是假象，不代表没上线** |
| 推送时 stderr 出现 `fatal: 对路径 ...system-commandline-sentinel-files 的访问被拒绝` | 沙箱噪音，看最后一行 `xxxx..yyyy main -> main` 才是结果 |
| 无头截图里加载页的大字 `LINAO` 不出现 | GSAP 时间线 + Chrome 虚拟时间的老问题，不是样式坏了；用真实浏览器看 |
| 无头截图卡住不返回 | 页面有 WebGL（three.js 星空），别加 `--disable-gpu` |

## 样式入口

- 封面/标题的渐变字：`assets/gtext.css`
  - 整个站点：`:root` 里的 `--gt-gradient` / `--gt-body` / `--gt-speed` / `--gt-scale`
  - 白纸封面：`.cover-card` 覆盖 `--gt-gradient`（标题）、`--gt-cta`（ENTER 文字与下划线）
  - `--gt-scale` 越小，一句标题里的色阶跨度越宽（现在 180%）
- 封面结构：`index.html` 里 `#cover > .cover-card`（`.cc-mid` 标题区、`.cc-bottom` 的 ENTER）
- 加载页：`index.html` 里 `.ldr*` 一组 class + 文件底部 GSAP 时间线
