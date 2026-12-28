'use client'

import { BarChart3, BookOpen, Cable, CalendarClock, LogOut, Workflow } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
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
import { PIPELINE_MANAGEMENT_ENABLED, PIPELINE_MANAGEMENT_HREF } from '@/lib/pipeline-management'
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
  ...(PIPELINE_MANAGEMENT_ENABLED
    ? [{ href: PIPELINE_MANAGEMENT_HREF, label: 'Pipelines', icon: Workflow }]
    : []),
  {
    href: '/dashboard/connections',
    label: 'Conexões',
    icon: Cable,
  },
  {
    href: '/dashboard/analytics',
    label: 'Métricas',
    icon: BarChart3,
  },
]

/** Collapsed, the button keeps the width of the rail, which is closing, instead of one of its own. */
const FOLLOWS_RAIL = 'min-w-8 group-data-[collapsible=icon]:w-full!'

/**
 * The highlight behind the buttons is the only full wash. A hovered button with the same one would
 * hide its arrival, so hover is lighter and clears on the click.
 */
const NAV_BUTTON =
  'hover:bg-sidebar-accent/50 active:bg-sidebar-accent/50 data-active:bg-transparent data-active:active:bg-transparent data-active:hover:bg-transparent'

/** From one item to the next, in spacing units: the 32 px button (`h-8`) and the `gap-1`. */
const NAV_ITEM_STEP = 9

interface DashboardSidebarProps {
  researcherName: string
  activeHref: string | undefined
}

/** Researcher navigation: full height, 48 px of icons when collapsed, a sheet on phones. */
export function DashboardSidebar({ researcherName, activeHref }: DashboardSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar()
  const signOut = useSignOut()
  const closeOnPhone = () => setOpenMobile(false)

  // The highlight leaves on the click, without waiting for the server; a route change settles it.
  const [move, setMove] = useState({ from: activeHref, to: activeHref })
  if (move.from !== activeHref) setMove({ from: activeHref, to: activeHref })
  const headTo = (href: string) => {
    // On phones the sheet is already leaving: a second movement would compete with it.
    if (!isMobile) setMove({ from: activeHref, to: href })
  }
  const highlighted = NAV_ITEMS.findIndex((item) => item.href === move.to)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 flex-row items-center justify-between overflow-hidden border-sidebar-border border-b px-3 group-data-[collapsible=icon]:pl-[9.5px]">
        <BrandLink
          href="/dashboard/sessions"
          onClick={closeOnPhone}
          onNavigate={() => headTo('/dashboard/sessions')}
        />
        <Kbd className="shrink-0 whitespace-nowrap group-data-[collapsible=icon]:hidden">
          Ctrl B
        </Kbd>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Laboratório</SidebarGroupLabel>
          <SidebarGroupContent className="relative isolate">
            {highlighted >= 0 && (
              <span
                aria-hidden="true"
                className="sidebar-highlight pointer-events-none absolute top-0 left-0 -z-10 h-8 w-full min-w-8 rounded-md bg-sidebar-accent"
                style={{ translate: `0 calc(var(--spacing) * ${highlighted * NAV_ITEM_STEP})` }}
              />
            )}
            <SidebarMenu className="gap-1">
              {NAV_ITEMS.map((item, index) => {
                const Icon = item.icon
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={index === highlighted}
                      tooltip={item.label}
                      className={cn(FOLLOWS_RAIL, NAV_BUTTON)}
                    >
                      <Link
                        href={item.href}
                        aria-current={item.href === activeHref ? 'page' : undefined}
                        onClick={closeOnPhone}
                        onNavigate={() => headTo(item.href)}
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

      <SidebarFooter className="overflow-hidden border-sidebar-border border-t p-3 group-data-[collapsible=icon]:p-2">
        <p className="truncate font-medium text-sidebar-foreground text-xs group-data-[collapsible=icon]:hidden">
          {researcherName}
        </p>
        <SidebarThemeToggle />
        <SidebarMenuButton
          variant="outline"
          tooltip="Sair"
          onClick={signOut}
          className={cn(FOLLOWS_RAIL, 'justify-center font-medium')}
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
