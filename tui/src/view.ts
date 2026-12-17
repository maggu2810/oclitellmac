import type { BudgetData, ProviderBudget } from './types'

export type SidebarMode = 'current' | 'all' | 'hidden' | 'masked'

export const SIDEBAR_MODES: readonly SidebarMode[] = ['current', 'all', 'hidden', 'masked']
export const DEFAULT_SIDEBAR_MODE: SidebarMode = 'current'

export const MODE_DESCRIPTIONS: Record<SidebarMode, string> = {
  current: 'Budget of the selected model\'s provider',
  all: 'Budgets of all providers',
  hidden: 'Hide all budget information',
  masked: 'Only progress bar and percent of the selected provider',
}

/**
 * Parse a mode name (case-insensitive, surrounding whitespace ignored)
 */
export function parseMode(text: unknown): SidebarMode | undefined {
  if (typeof text !== 'string') return undefined
  const value = text.trim().toLowerCase()
  return SIDEBAR_MODES.find((mode) => mode === value)
}

/** Gateway root of a base URL, as oclitellmac-server records it: no trailing `/v1` or slash. */
export function gatewayRoot(baseURL: unknown): string | undefined {
  if (typeof baseURL !== 'string' || baseURL.length === 0) return undefined
  return baseURL.replace(/\/v1\/?$/, '').replace(/\/+$/, '')
}

/**
 * Budgets the sidebar renders for a mode.
 * `current` and `masked` only ever include the provider of the selected model: its own budget, or
 * when it is not an oclitellmac provider (such as OpenCode's built-in `litellm`), the budgets
 * tracked for the same gateway (`gateway`, the selected provider's base URL).
 */
export function selectBudgets(
  mode: SidebarMode,
  budgets: BudgetData,
  providerID: string | undefined,
  gateway?: string,
): ProviderBudget[] {
  if (mode === 'hidden') return []
  if (mode === 'all') return Object.values(budgets)
  if (!providerID) return []
  const budget = budgets[providerID] ?? Object.values(budgets).find((b) => b.providerKey === providerID)
  if (budget) return [budget]
  const root = gatewayRoot(gateway)
  return root ? Object.values(budgets).filter((b) => b.baseUrl === root) : []
}

/**
 * Whether the panel header is shown (hidden/masked avoid advertising names)
 */
export function showsHeader(mode: SidebarMode): boolean {
  return mode === 'all' || mode === 'current'
}
