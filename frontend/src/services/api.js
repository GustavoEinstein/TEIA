import axios from "axios"

/**
 * Determina a base URL da API.
 * - Se VITE_API_URL começar com "/" → usa URL relativa (nginx proxy em produção)
 * - Se VITE_API_URL for URL absoluta → usa como está (desenvolvimento)
 * - Fallback → localhost:8000 (dev local)
 */
const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL
  if (!envUrl) return "http://localhost:8000/"
  if (envUrl.startsWith("/")) return envUrl
  return envUrl
}

const api = axios.create({
  baseURL: getApiBaseUrl(),
  withCredentials: true, // Envia e recebe cookies HttpOnly
})

// Token em memória sincronizado imediatamente (evita race condition do React state)
let inMemoryAccessToken = null
let getAccessTokenFn = () => inMemoryAccessToken

export const setInMemoryAccessToken = (token) => {
  inMemoryAccessToken = token || null
}

export const setAccessTokenGetter = (fn) => {
  getAccessTokenFn = fn
}

// 1. INTERCEPTOR DE REQUISIÇÃO (Envia o Token automaticamente)
api.interceptors.request.use(
  (config) => {
    const token =
      inMemoryAccessToken || (getAccessTokenFn ? getAccessTokenFn() : null)
    const isAuthEndpoint =
      config.url?.includes("api/token/") ||
      config.url?.includes("api/register/")

    // Não envia Authorization antigo em rotas públicas de login/refresh/registro
    if (token && !isAuthEndpoint) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

export const clearSessionStorageKeys = () => {
  localStorage.removeItem("access_token")
  localStorage.removeItem("user_name")
  localStorage.removeItem("user_disciplina")
  localStorage.removeItem("user_avatar")
  localStorage.removeItem("user_pontos")
  localStorage.removeItem("user_nivel")
  localStorage.removeItem("is_superuser")
}

// Single-flight lock para refresh de token: evita race condition com
// ROTATE_REFRESH_TOKENS + BLACKLIST_AFTER_ROTATION quando múltiplas requisições
// recebem 401 ao mesmo tempo (ex.: Header disparando /me e /notificacoes juntos).
let refreshPromise = null
let isRedirectingToLogin = false

export const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = api
      .post("api/token/refresh/")
      .then((refreshResponse) => {
        const newAccess = refreshResponse.data?.access
        if (!newAccess) {
          throw new Error("Token de acesso não retornado na renovação.")
        }
        // Atualiza imediatamente em memória antes de liberar requisições na fila
        setInMemoryAccessToken(newAccess)
        window.dispatchEvent(
          new CustomEvent("tokenRefreshed", {
            detail: { accessToken: newAccess },
          }),
        )
        return newAccess
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

const redirectToExpiredLogin = () => {
  setInMemoryAccessToken(null)
  clearSessionStorageKeys()
  if (!isRedirectingToLogin) {
    isRedirectingToLogin = true
    window.location.href = "/login?expired=true"
  }
}

// 2. INTERCEPTOR DE RESPOSTA (Renova token via cookie HttpOnly se expirar)
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (error.response && error.response.status === 401 && originalRequest) {
      const currentPath = window.location.pathname
      const isPublicAuthPage =
        currentPath === "/" ||
        currentPath.includes("/login") ||
        currentPath.includes("/register") ||
        currentPath.includes("/esqueceu-senha") ||
        currentPath.includes("/redefinir-senha") ||
        currentPath.includes("/nova-senha")
      const isAuthLifecycleRequest =
        originalRequest.url?.includes("api/token/") ||
        originalRequest.url?.includes("api/logout/")

      if (!isPublicAuthPage && !isAuthLifecycleRequest) {
        const isTokenError =
          error.response.data && error.response.data.code === "token_not_valid"

        if (isTokenError && !originalRequest._retry) {
          originalRequest._retry = true

          // Se outro request paralelo acabou de renovar o token enquanto este
          // ainda estava em voo com o token antigo, reutiliza o token já renovado.
          const sentAuthHeader = originalRequest.headers?.Authorization
          if (
            inMemoryAccessToken &&
            sentAuthHeader &&
            sentAuthHeader !== `Bearer ${inMemoryAccessToken}`
          ) {
            originalRequest.headers.Authorization = `Bearer ${inMemoryAccessToken}`
            return api(originalRequest)
          }

          try {
            const newAccess = await refreshAccessToken()
            originalRequest.headers.Authorization = `Bearer ${newAccess}`
            return api(originalRequest)
          } catch (refreshError) {
            redirectToExpiredLogin()
            return Promise.reject(refreshError)
          }
        }

        if (isTokenError) {
          redirectToExpiredLogin()
        }
      }
    }

    return Promise.reject(error)
  },
)

export default api
