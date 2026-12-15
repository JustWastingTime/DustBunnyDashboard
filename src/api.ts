import { withGuildQuery } from './guild'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(withGuildQuery(url), {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown; message?: unknown } | null
    const raw = body?.error ?? body?.message
    const message = typeof raw === 'string' ? raw
      : raw && typeof raw === 'object' && 'message' in raw && typeof (raw as { message: unknown }).message === 'string'
        ? (raw as { message: string }).message
        : (response.statusText || `Request failed with ${response.status}`)
    throw new Error(message)
  }
  return response.status === 204 ? undefined as T : response.json()
}

export type SessionUser = {
  discordId: string
  username: string
  globalName: string | null
  avatar: string | null
  clubIds: string[]
  label: string | null
  isManager?: boolean
  isOwner?: boolean
}

export const api = {
  // Online (Vercel) endpoints
  publicDashboard: () => request<import('./types').PublicData>('/api/public/dashboard'),
  publicTenants: () => request<{ tenants: Array<{ guildId: string; slug: string; siteName: string }> }>('/api/public/tenants'),
  applyClubs: () => request<{ clubs: Array<{ circleId: string; name: string }> }>('/api/apply'),
  submitApplication: (body: unknown) => request<{ ok: true }>('/api/apply', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request<{ authenticated: boolean; user?: SessionUser; theme?: string }>('/api/auth/me'),
  logout: () => request<{ ok: true }>('/api/auth/me', { method: 'POST' }),
  staffApplicants: () => request<{ applicants: import('./types').Applicant[]; user: SessionUser }>('/api/applicants'),
  staffClubs: () => request<{
    clubs: import('./types').Club[]
    memberLinks: Array<{ umaId: string; discordId: string }>
    directory?: import('./types').MemberDirectoryRow[]
    user: SessionUser
    theme?: string
    applyWebhookUrl?: string
    staff?: Array<{ discordId: string; label: string; source: 'owner' | 'staff'; clubIds: string[] }>
    site?: { guildId: string; slug: string | null; nameTag?: string; nameTagColor?: string }
    /** The public page title staff set; empty when it uses the Discord server name. */
    siteName?: string
    serverName?: string | null
    /** Site owners and server admins may change the URL name. */
    canRenameSite?: boolean
    /** Premium server: image leaderboards and the full monthly report. */
    premium?: boolean
  }>('/api/clubs'),
  staffChannels: () =>
    request<{ channels: import('./types').DiscordChannel[]; error?: string }>('/api/clubs/channels'),
  staffBirthdays: () => request<import('./types').BirthdayPayload>('/api/birthdays'),
  staffSaveBirthdaySettings: (settings: Partial<import('./types').BirthdaySettings>) =>
    request<import('./types').BirthdayPayload>('/api/birthdays', { method: 'PUT', body: JSON.stringify({ settings }) }),
  staffSaveMemberBirthday: (discordId: string, month: number, day: number | null) =>
    request<import('./types').BirthdayPayload>('/api/birthdays', { method: 'PUT', body: JSON.stringify({ member: { discordId, month, day } }) }),
  staffClearMemberBirthday: (discordId: string) =>
    request<import('./types').BirthdayPayload>('/api/birthdays', { method: 'PUT', body: JSON.stringify({ member: { discordId, clear: true } }) }),
  staffTestBirthdayWish: () =>
    request<{ ok: true; asPersona?: boolean; hasOshi?: boolean }>('/api/birthdays', { method: 'PUT', body: JSON.stringify({ test: true }) }),
  staffMemberProfile: (umaId: string) =>
    request<import('./types').TrainerMiniProfile>(`/api/clubs?profile=${encodeURIComponent(umaId)}`),
  staffUpdateClub: (circleId: string, body: unknown) =>
    request<import('./types').Club>(`/api/clubs?circleId=${encodeURIComponent(circleId)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  staffAddClub: (circleId: string) =>
    request<import('./types').Club>('/api/clubs', {
      method: 'POST',
      body: JSON.stringify({ create: true, circleId }),
    }),
  staffReorderClubs: (circleIds: string[]) =>
    request<{ clubs: import('./types').Club[] }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ order: true, circleIds }),
    }),
  staffSaveMemberLink: (umaId: string, discordId: string | null) =>
    request<{ umaId: string; discordId: string | null }>('/api/clubs?link=1', {
      method: 'PUT',
      body: JSON.stringify({ umaId, discordId: discordId || '', link: true }),
    }),
  staffSaveTheme: (theme: string) =>
    request<{ theme: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ site: true, theme }),
    }),
  staffSaveSiteName: (siteName: string) =>
    request<{ siteName: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ site: true, siteName }),
    }),
  staffSaveNameTag: (nameTag: string, nameTagColor: string) =>
    request<{ nameTag: string; nameTagColor: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ site: true, nameTag, nameTagColor }),
    }),
  staffSaveWebhook: (applyWebhookUrl: string) =>
    request<{ applyWebhookUrl: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ site: true, applyWebhookUrl }),
    }),
  staffSaveSlug: (slug: string) =>
    request<{ slug: string | null; path: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ site: true, slug }),
    }),
  /** Discord posting for one club. Only the fields sent are changed. */
  staffSaveLeaderboard: (circleId: string, patch: import('./types').ClubPostingPatch) =>
    request<{
      circleId: string
      showTotal: boolean
      showAvg: boolean
      showToday: boolean
      leaderboardFormat: import('./types').LeaderboardFormat
      reportChannelId: string | null
      leaderboardChannelId: string | null
    }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ leaderboard: true, circleId, ...patch }),
    }),
  staffAddStaff: (body: { discordId: string; label?: string }) =>
    request<{ staff: { discordId: string; label: string; source: 'staff'; clubIds: string[] } }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ staff: true, ...body }),
    }),
  staffRemoveStaff: (discordId: string) =>
    request<{ ok: true; discordId: string }>('/api/clubs', {
      method: 'PUT',
      body: JSON.stringify({ staff: true, remove: true, discordId }),
    }),
  staffPlan: () =>
    request<{
      board: { status: string; updatedAt?: string | null; confirmedAt?: string | null }
      assignments: import('./types').Assignment[]
      clubs: import('./types').Club[]
      user: SessionUser
    }>('/api/planning'),
  staffSavePlan: (assignments: import('./types').Assignment[]) =>
    request<{
      board: { status: string; updatedAt?: string | null; confirmedAt?: string | null }
      assignments: import('./types').Assignment[]
    }>('/api/planning', { method: 'PUT', body: JSON.stringify({ assignments }) }),
  staffConfirmPlan: () =>
    request<{
      board: { status: string; updatedAt?: string | null; confirmedAt?: string | null }
      assignments: import('./types').Assignment[]
    }>('/api/planning?action=confirm', { method: 'POST' }),
  staffAddApplicant: (body: unknown) => request('/api/applicants', { method: 'POST', body: JSON.stringify(body) }),
  staffUpdateApplicant: (umaId: string, body: unknown) =>
    request(`/api/applicants?umaId=${encodeURIComponent(umaId)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  staffDeleteApplicant: (umaId: string) =>
    request<void>(`/api/applicants?umaId=${encodeURIComponent(umaId)}`, { method: 'DELETE' }),
  staffTourneys: () => request<import('./types').TourneyPayload>('/api/tourneys'),
  staffSaveTourney: (tourney: import('./types').Tourney) =>
    request<import('./types').TourneyPayload>('/api/tourneys', { method: 'PUT', body: JSON.stringify({ tourney }) }),
  staffDeleteTourney: (id: string) =>
    request<import('./types').TourneyPayload>(`/api/tourneys?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  staffBlacklist: () => request<{ entries: import('./types').BlacklistEntry[]; user: SessionUser }>('/api/blacklist'),
  staffAddBlacklist: (body: unknown) =>
    request<import('./types').BlacklistEntry>('/api/blacklist', { method: 'POST', body: JSON.stringify(body) }),
  staffDeleteBlacklist: (id: number) =>
    request<void>(`/api/blacklist?id=${encodeURIComponent(String(id))}`, { method: 'DELETE' }),

  // Local SQLite workspace endpoints
  state: () => request<import('./types').DashboardState>('/api/state'),
  sync: () => request<import('./types').DashboardState>('/api/sync', { method: 'POST' }),
  addClub: (body: unknown) => request('/api/clubs', { method: 'POST', body: JSON.stringify(body) }),
  updateClub: (id: string, body: unknown) => request(`/api/clubs/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteClub: (id: string) => request(`/api/clubs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addApplicant: (body: unknown) => request('/api/applicants', { method: 'POST', body: JSON.stringify(body) }),
  updateApplicant: (id: string, body: unknown) => request(`/api/applicants/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteApplicant: (id: string) => request(`/api/applicants/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  savePlan: (assignments: import('./types').Assignment[]) => request('/api/planning', { method: 'PUT', body: JSON.stringify({ assignments }) }),
  confirmPlan: () => request('/api/planning/confirm', { method: 'POST' }),
  preview: () => request<{ previous: unknown; next: unknown }>('/api/publication/preview'),
  publish: () => request<{ destination: string }>('/api/publication/publish', { method: 'POST' }),
}
