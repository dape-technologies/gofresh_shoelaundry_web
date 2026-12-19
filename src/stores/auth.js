import { defineStore } from 'pinia'
import { endSession, resumeSession, startSession } from '../services/offline'
import { api, clearSessionState, initializeCsrf, keepSessionAlive, resetAuthFailure } from '../services/api'

export const useAuthStore = defineStore('auth', {
  state: () => ({ user: null, initialized: false }),
  getters: {
    isAuthenticated: (state) => Boolean(state.user),
    isAdmin: (state) => state.user?.role === 'admin',
  },
  actions: {
    async initialize() {
      if (this.initialized) return
      if (localStorage.getItem('go-fresh:signed-out')) {
        this.initialized = true
        return
      }
      try {
        const { data } = await api.get('/me', { timeout: 7000 })
        this.user = data.user
      } catch (error) {
        this.user = await resumeSession(error).catch(() => null)
        if (!this.user) endSession()
      } finally {
        await startSession(this.user)
        this.initialized = true
      }
    },
    async login(credentials) {
      await initializeCsrf()
      const { data } = await api.post('/login', credentials)
      localStorage.removeItem('go-fresh:signed-out')
      this.user = data.user
      this.initialized = true
      resetAuthFailure()
      await startSession(this.user)
    },
    async logout() {
      localStorage.setItem('go-fresh:signed-out', '1')
      endSession()
      try {
        await initializeCsrf()
        await api.post('/logout')
      } finally {
        this.user = null
        this.initialized = true
        clearSessionState()
      }
    },
    async refreshSession() {
      if (!this.user) return
      try {
        const user = await keepSessionAlive(true)
        if (user?.id !== this.user?.id) return window.dispatchEvent(new Event('auth:expired'))
        this.user = user
      } catch {
        // The shared API handler moves an expired session to login once.
      }
    },
    expireSession() {
      endSession()
      this.user = null
      this.initialized = true
      clearSessionState()
    },
  },
})
