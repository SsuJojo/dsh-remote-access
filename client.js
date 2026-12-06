// dsh-remote-access — browser half.
// Own code only: fixed-port relay settings, startup install nudge, auto-update
// check, and mobile Enter-to-send. dsh-web-mobile stays unmodified.
window.__ModuleLoader__.load({
  id: 'dsh-remote-access',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const NS = 'settings.remoteAccess'
    const SETTINGS_NS = 'dsh-remote-access'
    const MOBILE_PACKAGE = 'dsh-web-mobile'
    const MOBILE_QUERY = '(max-width: 1023px) and (pointer: coarse)'
    const COMPOSER_SELECTOR = '[data-composer-input], textarea, [contenteditable="true"]'
    const TRIGGER_MENU_SELECTOR = '[data-trigger-menu]'
    const UPDATE_CHECK_KEY = 'dsh-remote-access:mobile-update-check'

    let promptedThisBoot = false
    let updateCheckedThisBoot = false

    const FIELDS = [
      { key: 'enabled', label: 'enabled', hint: 'enabledHint', numeric: false },
      { key: 'bindHost', label: 'bindHost', hint: 'bindHostHint', numeric: false },
      { key: 'bindPort', label: 'bindPort', hint: 'bindPortHint', numeric: true },
      { key: 'targetHost', label: 'targetHost', hint: 'targetHostHint', numeric: false },
      { key: 'launchToken', label: 'launchToken', hint: 'launchTokenHint', numeric: false },
      { key: 'pinLaunchToken', label: 'pinLaunchToken', hint: 'pinLaunchTokenHint', numeric: false },
      { key: 'trustedHostsCsv', label: 'trustedHostsCsv', hint: 'trustedHostsCsvHint', numeric: false },
      { key: 'registerTrustedHosts', label: 'registerTrustedHosts', hint: 'registerTrustedHostsHint', numeric: false },
      { key: 'writeStateFile', label: 'writeStateFile', hint: 'writeStateFileHint', numeric: false },
    ]

    const en = {
      title: 'Remote access',
      description: 'Fixed Tailscale port for the desktop WebUI. Mobile UI stays in the unmodified dsh-web-mobile plugin.',
      enabled: 'Enable relay', enabledHint: 'Exactly true or false; any other value stops the relay.',
      bindHost: 'Bind IP', bindHostHint: '0.0.0.0 listens on every interface; a concrete IP such as 100.64.0.1 listens only there.',
      bindPort: 'Bind port', bindPortHint: 'Fixed Tailscale port, e.g. 3080.',
      targetHost: 'Target host', targetHostHint: 'Loopback host; normally 127.0.0.1.',
      launchToken: 'Launch key', launchTokenHint: '43-character base64url token; treat it as a password.',
      pinLaunchToken: 'Pin launch key', pinLaunchTokenHint: 'Exactly true or false; needs a desktop restart.',
      trustedHostsCsv: 'Trusted hosts', trustedHostsCsvHint: 'Required with 0.0.0.0: the address you open in the browser, e.g. 100.64.0.1:3080. Comma-separated.',
      registerTrustedHosts: 'Register trusted hosts', registerTrustedHostsHint: 'Exactly true or false.',
      writeStateFile: 'Write state file', writeStateFileHint: 'true/false. Write ~/.dsh/dsh-remote-access.state.',
      overridden: 'Overridden', reset: 'Reset', readOnly: 'Read-only.',
      unavailable: 'Not loaded.', save: 'Save', saving: 'Saving...',
      saveFailed: 'Not accepted; values kept for editing.', invalidNumber: 'Enter a number.',
      installTitle: 'Install mobile adaptation',
      installBody: 'Remote access works best with dsh-web-mobile installed. Install or enable the latest version for touch layout, keyboard lift, and phone navigation.',
      installButton: 'Install / enable dsh-web-mobile', maybeLater: 'Later',
      installing: 'Working...', installDone: 'Done. Reload is recommended.',
      installFailed: 'Could not complete automatically. Open Plugins and install dsh-web-mobile.',
    }

    const zh = {
      title: '远程访问',
      description: '桌面版 WebUI 的固定 Tailscale 端口；移动端适配由原版 dsh-web-mobile 提供。',
      enabled: '启用转发', enabledHint: '只填 true 或 false；其它值会停止转发。',
      bindHost: '绑定 IP', bindHostHint: '0.0.0.0 监听所有网卡；填具体 IP（如 100.64.0.1）则只监听该地址。',
      bindPort: '绑定端口', bindPortHint: '暴露给 Tailscale 的固定端口，例如 3080。',
      targetHost: '目标主机', targetHostHint: '回环地址，通常是 127.0.0.1。',
      launchToken: '启动 Key', launchTokenHint: '43 位 base64url token，当成密码看待。',
      pinLaunchToken: '固定启动 Key', pinLaunchTokenHint: '只填 true 或 false；需重启桌面端。',
      trustedHostsCsv: '可信 Host', trustedHostsCsvHint: '绑定 0.0.0.0 时必填：浏览器实际打开的地址，如 100.64.0.1:3080；逗号分隔。',
      registerTrustedHosts: '注册可信 Host', registerTrustedHostsHint: '只填 true 或 false。',
      writeStateFile: '写入状态文件', writeStateFileHint: 'true/false。写 ~/.dsh/dsh-remote-access.state。',
      overridden: '已覆盖', reset: '重置', readOnly: '只读。',
      unavailable: '未加载。', save: '保存', saving: '保存中...',
      saveFailed: '未被接受，已保留供修改。', invalidNumber: '请填数字。',
      installTitle: '安装移动端适配',
      installBody: '建议安装 dsh-web-mobile，以获得触屏布局、键盘顶起和手机导航。',
      installButton: '安装 / 启用 dsh-web-mobile', maybeLater: '稍后',
      installing: '处理中...', installDone: '已完成。建议刷新页面。',
      installFailed: '无法自动完成。请打开插件页安装 dsh-web-mobile。',
    }

    function triggerMenuOpen() {
      for (const menu of document.querySelectorAll(TRIGGER_MENU_SELECTOR)) {
        const box = menu.getBoundingClientRect()
        if (box.width > 0 && box.height > 0) return true
      }
      return false
    }

    function findSendButton(composer) {
      const root = composer.closest('[data-composer-card]') || composer.parentElement?.parentElement || document
      const buttons = [...root.querySelectorAll('button')]
      return buttons.find((button) => {
        if (button.disabled) return false
        const label = `${button.getAttribute('aria-label') || ''} ${button.getAttribute('title') || ''} ${button.textContent || ''}`.trim()
        return /发送消息|send message/i.test(label) || /^发送$|^send$/i.test(label)
      }) || null
    }

    /** Owned fix: Enter sends on mobile, handled before dsh-web-mobile sees it. */
    function installMobileEnterSend(ctx) {
      ctx.effect(() => {
        if (typeof window.matchMedia !== 'function') return undefined
        const query = window.matchMedia(MOBILE_QUERY)
        const onKeyDown = (event) => {
          if (!query.matches || event.key !== 'Enter') return
          if (event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
          const target = event.target
          if (!(target instanceof Element)) return
          const composer = target.closest(COMPOSER_SELECTOR)
          if (composer === null) return
          if (triggerMenuOpen()) return
          const send = findSendButton(composer)
          if (send === null) return
          event.preventDefault()
          event.stopPropagation()
          send.click()
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, 'dsh-remote-access: mobile Enter sends')
    }

    function errorMessage(result) {
      if (result === undefined || result === null) return ''
      if (result.ok === false) return result.error?.message ?? 'request refused'
      if (result.error !== undefined) return String(result.error.message ?? result.error)
      return ''
    }

    async function detectMobile(ctx) {
      const answer = await ctx.remote.pluginManager.listBundles()
      if (!answer.ok) return null
      const bundle = answer.value.find((item) => item.name === MOBILE_PACKAGE)
      if (bundle === undefined) return null
      return { installed: !!bundle.installed, enabled: !!bundle.enabled, version: bundle.version, updateKind: bundle.update }
    }

    async function autoUpdateMobile(ctx, info) {
      if (updateCheckedThisBoot) return
      updateCheckedThisBoot = true
      if (!info?.installed || info.updateKind !== 'registry') return
      try {
        const last = Number(localStorage.getItem(UPDATE_CHECK_KEY) || 0)
        if (Date.now() - last < 86_400_000) return
        localStorage.setItem(UPDATE_CHECK_KEY, String(Date.now()))
        const list = await ctx.remote.pluginManager.listVersions(MOBILE_PACKAGE, {})
        if (!list.ok || list.value.status !== 'listed') return
        const target = list.value.versions.find((v) => v.bundle && !v.incompatible && !v.deprecated && !v.prerelease)
        if (target === undefined || target.version === info.version) return
        await ctx.remote.pluginManager.updateBundle(MOBILE_PACKAGE, target.version, {
          registry: list.value.registry, requestId: crypto.randomUUID(),
        })
      } catch {}
    }

    async function installOrEnableMobile(ctx, info) {
      const manager = ctx.remote.pluginManager
      if (info?.installed && !info.enabled) {
        const result = await manager.setBundleEnabled(MOBILE_PACKAGE, true)
        const error = errorMessage(result)
        if (error !== '') throw new Error(error)
        return result
      }
      const inspected = await manager.inspect(MOBILE_PACKAGE, { registry: null })
      if (!inspected.ok) throw new Error(errorMessage(inspected))
      if (inspected.value.status !== 'accepted' || !inspected.value.bundle) throw new Error('not installable')
      const result = await manager.installBundle(`${inspected.value.name}@${inspected.value.version}`, {
        enabled: true, saveExact: true, registry: inspected.value.registry,
        expected: { name: inspected.value.name, version: inspected.value.version },
        requestId: crypto.randomUUID(),
      })
      const error = errorMessage(result)
      if (error !== '') throw new Error(error)
      return result
    }

    function modalStyle() {
      return {
        position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'auto',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        background: 'var(--dsw-alias-bg-mask-1, rgba(0,0,0,.45))',
      }
    }

    function dialogStyle() {
      return {
        width: 'min(420px, calc(100vw - 32px))', padding: 16, borderRadius: 16,
        background: 'var(--dsw-alias-bg-layer-2, #fff)', color: 'var(--dsw-alias-label-primary, #222)',
        border: '1px solid var(--dsw-alias-border-l2, #ccc)', boxShadow: 'var(--dsw-elevation-panel)',
      }
    }

    function InstallPrompt(props) {
      const connectionState = props.useConnectionState((state) => state)
      const [open, setOpen] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const dialogRef = React.useRef(null)
      const t = props.t

      React.useEffect(() => {
        if (connectionState !== 'connected') return undefined
        let cancelled = false
        void props.detect().then((info) => {
          if (cancelled) return
          if ((info === null || !info.installed || !info.enabled) && !promptedThisBoot) {
            promptedThisBoot = true
            setOpen(true)
          }
        }).catch(() => {})
        return () => { cancelled = true }
      }, [connectionState, props])

      React.useEffect(() => {
        if (!open) return undefined
        dialogRef.current?.focus()
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [open])

      if (!open) return null
      const primary = async () => {
        setBusy(true); setMessage('')
        try { await props.act(); setMessage(t('installDone')); setOpen(false) } catch (error) {
          setMessage(`${t('installFailed')}: ${String(error?.message ?? error)}`)
        } finally { setBusy(false) }
      }
      return h('div', { style: modalStyle(), onClick: (e) => { if (e.target === e.currentTarget) setOpen(false) } },
        h('div', { ref: dialogRef, tabIndex: -1, role: 'dialog', 'aria-modal': 'true', style: dialogStyle() },
          h('h2', { style: { margin: '0 0 8px', fontSize: 16 } }, t('installTitle')),
          h('p', { style: { margin: '0 0 12px', color: 'var(--dsw-alias-label-secondary, #666)' } }, t('installBody')),
          message !== '' && h('p', { role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary, #c33)' } }, message),
          h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
            h('button', { type: 'button', onClick: () => setOpen(false) }, t('maybeLater')),
            h('button', { type: 'button', disabled: busy, onClick: primary }, busy ? t('installing') : t('installButton')),
          ),
        ),
      )
    }

    function installPrompt(ctx) {
      const manager = ctx.remote?.pluginManager
      const connection = ctx.connection
      if (manager === undefined || connection?.state === undefined) return
      let lastInfo = null
      const detect = async () => {
        lastInfo = await detectMobile(ctx)
        void autoUpdateMobile(ctx, lastInfo)
        return lastInfo
      }
      const act = async () => installOrEnableMobile(ctx, lastInfo)
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'dsh-remote-access-install-prompt', order: 100, locale: NS,
        inject: () => ({ t: ctx.locale.bind(NS), useConnectionState: connection.state, detect, act }),
      }, InstallPrompt))
    }

    function RemoteAccessCard(props) {
      const t = props.t
      const form = props.form
      const [snap, setSnap] = React.useState(() => form.getSnapshot())
      const [draft, setDraft] = React.useState(() => ({ ...(form.getSnapshot().value ?? {}) }))
      const [message, setMessage] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      React.useEffect(() => form.subscribe(() => {
        const next = form.getSnapshot()
        setSnap(next)
        if (next.status === 'ready') setDraft({ ...(next.value ?? {}) })
      }), [form])

      if (props.view === 'summary') return t('description')
      if (snap.status === 'unavailable') return h('div', null, t('unavailable'))
      if (snap.status !== 'ready') return h('div', null, '...')

      const save = async () => {
        setBusy(true); setMessage('')
        try {
          for (const field of FIELDS) {
            const raw = draft[field.key]
            const value = field.numeric ? Number(raw) : raw
            const ok = await form.set(field.key, value)
            if (!ok) { setMessage(t('saveFailed')); break }
          }
        } finally { setBusy(false) }
      }

      return h('div', null,
        h('h3', null, t('title')),
        h('p', null, t('description')),
        ...FIELDS.map((field) => h('label', { key: field.key, style: { display: 'block', marginBottom: 10 } },
          h('div', null, t(field.label)),
          h('input', {
            value: draft[field.key] ?? '', disabled: busy || !snap.writable,
            onChange: (e) => setDraft((d) => ({ ...d, [field.key]: e.target.value })),
            style: { width: '100%', padding: '6px 8px', boxSizing: 'border-box' },
          }),
          h('small', null, t(field.hint)),
        )),
        message !== '' && h('p', { role: 'alert' }, message),
        h('div', { style: { display: 'flex', gap: 8 } },
          h('button', { type: 'button', disabled: busy, onClick: () => setDraft({ ...(snap.value ?? {}) }) }, t('reset')),
          h('button', { type: 'button', disabled: busy || !snap.writable, onClick: save }, busy ? t('saving') : t('save')),
        ),
      )
    }

    function installSettings(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-remote-access: dictionaries')
      const t = ctx.locale.bind(NS)
      const form = ctx.configForms.get(SETTINGS_NS)
      ctx.effect(() => ctx.configForms.whileServed([SETTINGS_NS], () => ctx.slots.inject('plugins.item', () => ctx.slots.register({
        name: 'plugins.item', id: 'remote-access', order: 40, label: () => t('title'), locale: NS,
        inject: () => ({ t, form }),
      }, RemoteAccessCard))), 'dsh-remote-access: settings page')
    }

    function apply(ctx) {
      installMobileEnterSend(ctx)
      installPrompt(ctx)
      installSettings(ctx)
    }

    return { apply, inject: ['slots', 'locale', 'configForms', 'connection', 'remote', 'remote.pluginManager'] }
  },
})
