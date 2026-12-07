'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { hosted } from '../lib/hosting'
import './workspace.css'

type Account = { id: string; name: string; connected: boolean; paired: boolean; plan: string; used: number;
  limit: number; billing: boolean; customer: boolean; trial_ends: number }
type Report = { id: number; incident: number; created: number; body: string }
const Workspace = createContext('local')
export function useWorkspace() { return useContext(Workspace) }

async function accountRequest(path: string, method = 'GET') {
  const response = await fetch('/account/' + path, { method, cache: 'no-store', credentials: 'same-origin' })
  if (response.status === 401) { window.location.replace('/'); throw new Error('Session expired.') }
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail || 'Request failed.')
  return data
}

function HostedWorkspace({children}: {children: ReactNode}) {
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [manage, setManage] = useState(false)
  const [token, setToken] = useState('')
  const [reports, setReports] = useState<Report[] | null>(null)
  const [busy, setBusy] = useState(false)
  const previousIdentity = useRef<string | undefined>(undefined)

  useEffect(() => {
    let active = true
    const read = async () => {
      try {
        const response = await fetch('/account/me', {cache: 'no-store'})
        if (response.status !== 401 && !response.ok) throw new Error('Workspace service unavailable.')
        const value = response.ok ? await response.json() : null
        if (active) {
          if (previousIdentity.current !== value?.id) { setReports(null); setToken(''); setManage(false) }
          previousIdentity.current = value?.id
          setAccount(value)
        }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Connection failed.') }
      finally { if (active) setLoading(false) }
    }
    void read()
    const timer = setInterval(read, 15000)
    return () => { active = false; clearInterval(timer) }
  }, [])

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  if (loading) return <main className="workspace-card" role="status">Opening workspace…</main>
  if (!account) return <main className="workspace-card">
    <h1>Sign in to OpsHub</h1>
    <p>Connect your infrastructure, investigate an incident and revisit your investigation history.</p>
    {error && <p role="alert">{error}</p>}
    <a className="workspace-primary" href="/account/login">Continue with GitHub</a>
  </main>

  const showManagement = manage || !account.connected || account.plan === 'expired'
  return <Workspace.Provider key={account.id} value={account.id}>
    <header className="workspace-bar">
      <strong>{account.name}’s workspace</strong>
      <span>{account.connected ? 'Connector online' : 'Connector offline'}</span>
      <button onClick={() => { setManage(!manage); setToken(''); setReports(null) }}>{manage && account.connected ? 'Back to dashboard' : 'Workspace settings'}</button>
      <button disabled={busy} onClick={() => act(async () => { await accountRequest('logout', 'POST'); window.location.replace('/') })}>Sign out</button>
    </header>
    {error && <p className="workspace-message" role="alert">{error}</p>}
    {showManagement ? <main className="workspace-card">
      <h1>Workspace settings</h1>
      <p>{account.plan === 'trial' ? 'Trial ends ' + new Date(account.trial_ends * 1000).toLocaleDateString() : account.plan}.
        {' '}{account.used} of {account.limit} monthly AI analyses used.</p>
      {account.billing && <button disabled={busy} onClick={() => act(async () => {
        const action = account.plan === 'subscribed' ? 'portal' : 'checkout'
        window.location.assign((await accountRequest('billing/' + action, 'POST')).url)
      })}>{account.plan === 'subscribed' ? 'Manage subscription' : 'Subscribe'}</button>}
      {account.billing && account.customer && account.plan !== 'subscribed' && <button disabled={busy}
        onClick={() => act(async () => window.location.assign((await accountRequest('billing/portal', 'POST')).url))}>Billing portal</button>}
      <h2>Connect a runtime</h2>
      <p>Pair one dedicated OpsHub installation. Its collector, service credentials and runbooks stay with that installation.</p>
      <p>Workspace ID <code>{account.id}</code></p>
      <button disabled={busy} onClick={() => act(async () => {
        if (account.paired && !window.confirm('Replace the token and disconnect the current connector?')) return
        const data = await accountRequest('connector/issue', 'POST')
        setToken(data.token); setAccount(await accountRequest('me'))
      })}>{account.paired ? 'Rotate connector token' : 'Create connector token'}</button>
      {account.paired && <button disabled={busy} onClick={() => act(async () => {
        if (!window.confirm('Disconnect this runtime and revoke its token?')) return
        await accountRequest('connector/revoke', 'POST'); setToken(''); setAccount(await accountRequest('me'))
      })}>Revoke token</button>}
      {token && <div role="status"><p>Copy this token to the connector now. It is shown once.</p><code>{token}</code>
        <p>Set <code>OPSHUB_CONNECTOR_TOKEN</code> and <code>OPSHUB_WORKSPACE_ID</code> on your runtime.
        Start <code>python -m hosted.connector</code> using the setup guide.</p></div>}
      <h2>Investigation history</h2>
      <button disabled={busy} onClick={() => act(async () => setReports(await accountRequest('reports')))}>Load recent reports</button>
      {reports && reports.length > 0 && <button disabled={busy} onClick={() => act(async () => {
        if (!window.confirm('Permanently remove all saved reports from this hosted workspace?')) return
        await accountRequest('reports', 'DELETE'); setReports([])
      })}>Clear hosted history</button>}
      {reports?.length === 0 && <p>No completed analyses yet.</p>}
      {reports?.map(r => <details key={r.id}><summary>Incident #{r.incident} · {new Date(r.created * 1000).toLocaleString()}</summary><pre>{r.body}</pre></details>)}
    </main> : children}
  </Workspace.Provider>
}

export function WorkspaceGate({children}: {children: ReactNode}) {
  return hosted ? <HostedWorkspace>{children}</HostedWorkspace> : children
}
