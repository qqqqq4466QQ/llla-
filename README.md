# LINAO VIRTUAL HOME

个人站，纯手写 HTML / CSS / JS，没有框架、没有构建步骤。推到 GitHub，Cloudflare 自动部署。

线上：**https://lilinaonb.dpdns.org/**

## 结构

| 路径 | 是什么 |
| --- | --- |
| `/` | 上下滚动的单页：首屏 / 关于 / 作品 / 日志 / 联系 |
| `/posts/` | 博文列表（`posts/index.html` 里的 `POSTS` 数组驱动） |
| `/gallery/` | 相册，点开看大图 |
| `/guestbook/` | 匿名留言板（Cloudflare Worker + KV） |

## 改东西之前先看

- 部署链路、推送命令、验证方法：见 [DEPLOY.md](./DEPLOY.md)
- 渐变字工具：`assets/gtext.css`（`--gt-gradient` / `--gt-scale` / `--gt-speed`）
- 首屏三行英文打字动画：`index.html` 里 `LINES` 与 `CFG`

## 本地预览

```bash
python -m http.server 8123
# http://127.0.0.1:8123/
```

## 变更记录（重要节点）

- `0978dba` 首页改成上下滚动的单页骨架
- `ef53732` 首屏接入打字动画
- 删除了早期的 AIR 3S 三维拆解实验室（`/lab/`）及其文章
