'use client'

import { BarChart3, BookOpen, CalendarClock, LogOut } from 'lucide-react'
import Link from 'next/link'
import { BrandLink } from '@/components/layout/brand-link'
import { THEME_OPTIONS } from '@/components/layout/theme-toggle'
import { Kbd } from '@/components/ui/kbd'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSignOut } from '@/hooks/use-sign-out'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/theme-store'

export const NAV_ITEMS = [
  {
    href: '/dashboard/sessions',
    label: 'Sessões',
    icon: CalendarClock,
  },
  {
    href: '/dashboard/knowledge',
    label: 'Base de conhecimento',
    icon: BookOpen,
  },
  {
    href: '/dashboard/analytics',
    label: 'Métricas',
    icon: BarChart3,
  },
] as const

interface DashboardSidebarProps {
  researcherName: string
  activeHref: string | undefined
}

/** Researcher navigation: full height, 48 px of icons when collapsed, a sheet on phones. */
export function DashboardSidebar({ researcherName, activeHref }: DashboardSidebarProps) {
  const { setOpenMobile } = useSidebar()
  const signOut = useSignOut()
  const closeOnPhone = () => setOpenMobile(false)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 flex-row items-center justify-between border-sidebar-border border-b px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <BrandLink href="/dashboard/sessions" onClick={closeOnPhone} />
        <Kbd className="group-data-[collapsible=icon]:hidden">Ctrl B</Kbd>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Laboratório</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon
                const isActive = item.href === activeHref
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                      <Link
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={closeOnPhone}
                      >
                        <Icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-sidebar-border border-t p-3 group-data-[collapsible=icon]:p-2">
        <p className="truncate font-medium text-sidebar-foreground text-xs group-data-[collapsible=icon]:hidden">
          {researcherName}
        </p>
        <SidebarThemeToggle />
        <SidebarMenuButton
          variant="outline"
          tooltip="Sair"
          onClick={signOut}
          className="justify-center font-medium"
        >
          <LogOut aria-hidden="true" />
          <span className="group-data-[collapsible=icon]:sr-only">Sair</span>
        </SidebarMenuButton>
      </SidebarFooter>
      <SidebarRail aria-label="Alternar barra lateral" title="Alternar barra lateral" />
    </Sidebar>
  )
}

/** Three icon segments in a row, stacked as 32 px buttons when the sidebar is collapsed. */
function SidebarThemeToggle() {
  const { state, isMobile } = useSidebar()
  const preference = useThemeStore((s) => s.preference)
  const hydrated = useThemeStore((s) => s.hydrated)
  const setPreference = useThemeStore((s) => s.setPreference)

  return (
    <fieldset
      aria-label="Tema da interface"
      className="flex rounded-md border border-sidebar-border bg-background p-0.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0"
    >
      {THEME_OPTIONS.map((option) => {
        const active = hydrated && preference === option.value
        const Icon = option.icon
        return (
          <Tooltip key={option.value}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={option.label}
                aria-pressed={active}
                onClick={() => setPreference(option.value)}
                className={cn(
                  'flex h-7 flex-1 items-center justify-center rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:rounded-md',
                  active
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side={state === 'collapsed' && !isMobile ? 'right' : 'top'}>
              {option.label}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </fieldset>
  )
}
