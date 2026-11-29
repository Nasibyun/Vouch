import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient } from '@tanstack/react-query'
import { App } from '@/App'
import { AppProviders } from '@/providers'
import { shouldRetry } from '@/lib/api/hooks'

export function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname + loc.search}</div>
}

export function renderApp(path = '/') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: (n, e) => shouldRetry(n, e) && n < 1, retryDelay: 10, staleTime: 0, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  })
  const utils = render(
    <AppProviders client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </AppProviders>,
  )
  return { ...utils, client }
}
