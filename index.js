// dsh-remote-access — host half.
// Exposes the desktop DSH WebUI on a fixed, Tailscale-reachable TCP port and
// manages browser auth policy. Mobile UI itself is provided by the unmodified
// dsh-web-mobile plugin; this plugin only adds its own fixes and prompts.
import net from 'node:net'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Resolve schemastery from the running profile: a linked workspace bundle cannot
// see profile node_modules through ordinary ESM resolution.
function resolveSchemastery() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profile = process.env.DSH_PROFILE || 'desktop'
  const bases = [
    process.env.DSH_PROFILE_DIR,
    join(home, 'profiles', profile),
    home,
    process.env.DSH_INSTALL_DIR,
  ].filter((base) => typeof base === 'string' && base !== '')
  for (const base of bases) {
    try {
      return createRequire(join(base, 'package.json'))('@deepseek-ai/schemastery')
    } catch {}
  }
  throw new Error('[dsh-remote-access] cannot resolve @deepseek-ai/schemastery from any DSH base')
}

const z = resolveSchemastery()

export const name = 'dsh-remote-access'

/**
 * Wildcard listen addresses. A browser never sends these as its Host header
 * (it sends the concrete IP it dialed), so registering them in the DSH
 * trustedHosts fence would authorize nothing. They are therefore skipped and
 * the real access address must come from `trustedHostsCsv`.
 */
const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', '[::]'])

function isWildcardHost(host) {
  return WILDCARD_HOSTS.has(host)
}

/** Settings exposed in Plugins → Remote access. String booleans keep the form simple. */
export const Config = z.object({
  enabled: z.string().default('true').volatile(),
  bindHost: z.string().default('0.0.0.0').volatile(),
  bindPort: z.number().step(1).min(1).max(65535).default(3080).volatile(),
  targetHost: z.string().default('127.0.0.1').volatile(),
  launchToken: z.string().default('').volatile(),
  pinLaunchToken: z.string().default('false').volatile(),
  trustedHostsCsv: z.string().default('').volatile(),
  registerTrustedHosts: z.string().default('true').volatile(),
  writeStateFile: z.string().default('true').volatile(),
})

const TOKEN = /^[A-Za-z0-9_-]{43}$/

function val(ref) {
  return ref !== null && typeof ref === 'object' && typeof ref.get === 'function' ? ref.get() : ref
}

function truthy(value) {
  return String(val(value) ?? '').trim().toLowerCase() === 'true'
}

function snapshot(config) {
  return {
    enabled: truthy(config.enabled),
    bindHost: String(val(config.bindHost) ?? '0.0.0.0').trim(),
    bindPort: Number(val(config.bindPort) ?? 3080),
    targetHost: String(val(config.targetHost) ?? '127.0.0.1').trim(),
    launchToken: String(val(config.launchToken) ?? '').trim(),
    pinLaunchToken: truthy(config.pinLaunchToken),
    trustedHostsCsv: String(val(config.trustedHostsCsv) ?? ''),
    registerTrustedHosts: truthy(config.registerTrustedHosts),
    writeStateFile: truthy(config.writeStateFile),
  }
}

function log(ctx, level, message) {
  const logger = ctx.logger
  if (logger !== undefined && typeof logger[level] === 'function') logger[level](message)
  else console[level === 'warn' ? 'warn' : 'log'](message)
}

function hostsFromCsv(text, bindHost, bindPort) {
  const entries = new Set()
  // A concrete bind IP is the address a remote browser dials, so trust it on
  // any port. A wildcard binds every interface but names no Host a browser
  // sends; trusting "0.0.0.0" would be a no-op grant, so it is skipped.
  if (!isWildcardHost(bindHost) && bindHost !== '') entries.add(`${bindHost}:${bindPort}`)
  for (const raw of String(text ?? '').split(',')) {
    const item = raw.trim()
    if (item !== '') entries.add(item)
  }
  return [...entries]
}

function homeDir() {
  return process.env.DSH_PROFILE_DIR || process.env.DSH_HOME || join(homedir(), '.dsh')
}

async function writeState(ctx, state) {
  try {
    const dir = homeDir()
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'dsh-remote-access.state'), `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  } catch (error) {
    log(ctx, 'warn', `[dsh-remote-access] state write failed: ${String(error)}`)
  }
}

function startRelay(ctx, getConfig) {
  let server = undefined
  let key = ''

  const stop = () => {
    if (server !== undefined) {
      server.close()
      server = undefined
    }
    key = ''
  }

  const refresh = async () => {
    const cfg = snapshot(getConfig())
    if (!cfg.enabled) {
      if (server !== undefined) log(ctx, 'info', '[dsh-remote-access] relay disabled')
      stop()
      return
    }
    const webServer = ctx.get('webServer')
    const targetPort = webServer?.port
    if (typeof targetPort !== 'number') {
      log(ctx, 'warn', '[dsh-remote-access] webServer port not ready; relay not started')
      return
    }
    const nextKey = `${cfg.bindHost}:${cfg.bindPort}>${cfg.targetHost}:${targetPort}`
    if (server !== undefined && key === nextKey) return
    stop()
    const next = net.createServer((client) => {
      client.setNoDelay(true)
      const upstream = net.connect({ host: cfg.targetHost, port: targetPort })
      upstream.setNoDelay(true)
      client.pipe(upstream)
      upstream.pipe(client)
      const close = () => { client.destroy(); upstream.destroy() }
      client.on('error', close)
      upstream.on('error', close)
      client.on('close', () => upstream.destroy())
      upstream.on('close', () => client.destroy())
    })
    next.on('error', (error) => {
      log(ctx, 'warn', `[dsh-remote-access] relay listen error ${nextKey}: ${error.message}`)
      if (server === next) {
        server = undefined
        key = ''
      }
    })
    next.listen(cfg.bindPort, cfg.bindHost, () => {
      key = nextKey
      log(ctx, 'info', `[dsh-remote-access] relay ${cfg.bindHost}:${cfg.bindPort} -> ${cfg.targetHost}:${targetPort}`)
      if (cfg.writeStateFile) {
        void writeState(ctx, {
          enabled: true,
          listen: `http://${cfg.bindHost}:${cfg.bindPort}`,
          target: `http://${cfg.targetHost}:${targetPort}`,
          tokenPinned: cfg.pinLaunchToken && TOKEN.test(cfg.launchToken),
          updatedAt: new Date().toISOString(),
        })
      }
    })
    server = next
  }

  ctx.effect(() => {
    const off = ctx.on('loader/volatile-update', () => { void refresh() })
    void refresh()
    ctx.inject(['webServer'], () => { void refresh() })
    return () => { off(); stop() }
  }, 'dsh-remote-access: TCP relay')
}

function configureConnection(ctx, getConfig) {
  const applyConnection = () => {
    const cfg = snapshot(getConfig())
    const connection = ctx.get('connection')
    if (connection === undefined) return
    const auth = connection.browserAuth
    if (cfg.pinLaunchToken) {
      if (!TOKEN.test(cfg.launchToken)) {
        log(ctx, 'warn', '[dsh-remote-access] launch key must be 43 base64url characters; not pinning')
      } else if (auth !== undefined) {
        auth.launchToken = cfg.launchToken
        log(ctx, 'info', '[dsh-remote-access] launch key pinned')
      }
    }
    if (cfg.registerTrustedHosts && Array.isArray(connection.trustedHosts)) {
      const wanted = hostsFromCsv(cfg.trustedHostsCsv, cfg.bindHost, cfg.bindPort)
      let changed = false
      for (const entry of wanted) {
        if (!connection.trustedHosts.includes(entry)) {
          connection.trustedHosts.push(entry)
          changed = true
        }
      }
      if (changed) log(ctx, 'info', `[dsh-remote-access] trusted hosts: ${wanted.join(', ')}`)
      // With a wildcard bind nothing names the concrete address, so the user
      // must declare it or the DSH Host fence answers 403 to every remote hit.
      if (wanted.length === 0 && isWildcardHost(cfg.bindHost)) {
        log(ctx, 'warn', '[dsh-remote-access] bind IP is a wildcard; set "Trusted hosts" to the address '
          + 'you open in the browser (e.g. 100.64.0.1:3080) or remote requests are refused')
      }
    }
  }

  ctx.effect(() => {
    const off = ctx.on('loader/volatile-update', applyConnection)
    applyConnection()
    ctx.inject(['connection'], applyConnection)
    return off
  }, 'dsh-remote-access: connection policy')
}

export function apply(ctx, config) {
  const getConfig = () => config
  startRelay(ctx, getConfig)
  configureConnection(ctx, getConfig)
}
