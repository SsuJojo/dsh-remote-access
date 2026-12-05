# DSH Remote Access

GitHub: https://github.com/SsuJojo/dsh-remote-access

一个 DSH 插件，把桌面版 DeepSeek Harness 的 WebUI（随机 `127.0.0.1` 端口）映射到一个固定的 Tailscale 可达地址，并提供设置面板、启动安装提示和移动端修复。

## 功能

- 在配置地址上监听 TCP，把流量透明转发到当前桌面 WebUI 的真实端口。
- 自动跟踪桌面 WebUI 端口变化（插件读取 `webServer.port`，不需要外部 watchdog）。
- 可固定启动 token（key），让手机端 URL 保持稳定。
- 可把绑定地址注册进 DSH 的 `trustedHosts` Host 安全检查。
- 启动时检查 `dsh-web-mobile` 是否已安装并启用；没有则弹窗提示，支持一键安装/启用最新版本。
- 对 registry 安装的 `dsh-web-mobile` 做每日一次最新版本检查和自动更新。
- 本插件自己的移动端修复：软键盘回车发送；`Shift+Enter` 仍换行。
- 不修改 `dsh-web-mobile`：触屏布局、键盘顶起、响应压缩、会话删除接口均由原版插件提供。
- 插件设置面板：插件页 →「远程访问」。

## 安装

1. 打开 DSH → 插件 → 添加插件 → 本地目录。
2. 选择本仓库根目录（包含 `package.json` 的这一层）。
3. 启用 `@local/dsh-remote-access`。
4. 首次启动时，按弹窗提示安装或启用 `dsh-web-mobile`。

也可以先手动安装 `dsh-web-mobile`；本插件不会修改它的代码。

## 设置项

| 项 | 默认值 | 说明 |
|---|---|---|
| Enable relay | `true` | 是否启动端口转发 |
| Bind IP | `100.72.54.81` | 具体本机 IP；DSH 不允许 `0.0.0.0` 之类通配地址 |
| Bind port | `3080` | 暴露给 Tailscale 的固定端口 |
| Target host | `127.0.0.1` | 桌面 WebUI 的回环地址 |
| Launch key | 空 | 43 位 base64url token；当成密码 |
| Pin launch key | `false` | 是否用上面的 token 覆盖进程启动 token；需重启桌面端生效 |
| Trusted hosts | 空 | 逗号分隔的额外 `host:port`；绑定 IP:端口自动加入 |
| Register trusted hosts | `true` | 把 Host 推入当前连接安全策略 |
| Write state file | `true` | 写 `~/.dsh/dsh-remote-access.state` 便于诊断 |

布尔项用字符串 `true` / `false`，请只填这两个值；其它写法会被当作 `false`。启动 Key 必须是 43 位 base64url 字符，非法值只会记日志并跳过固定。

## 手机访问

如果固定了 key：

```text
http://<bind-ip>:<bind-port>/?token=<launch-key>
```

如果没固定 key，首次仍需从桌面端 WebUI 地址栏拿到当前 token；cookie 有效期内不用重复带 token。

只在 Tailscale 网络内使用这个地址，不要把 token 或 URL 发到公网。

## 诊断

- 插件状态文件：`~/.dsh/dsh-remote-access.state`
- 直接验证：`curl.exe --noproxy '*' -o NUL -w '%{http_code}' http://<bind-ip>:<bind-port>/?token=<key>` 应返回 `303`。
- 设置改动后，relay 会立即按新 IP/端口重听；token 固定需要重启桌面 app。

## 许可证

本插件自身代码使用 MIT 许可证，见 `LICENSE`。`dsh-web-mobile` 保持独立安装，其代码和许可证不属于本仓库。
