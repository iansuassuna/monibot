'use client'

import { BarChart3, BookOpen, CalendarClock } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from '@/components/ui/sidebar'

const NAV_ITEMS = [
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

interface DashboardShellProps {
  researcherName: string
  children: ReactNode
}

/** Collapsible researcher workspace shell (`Sidebar` + `Breadcrumb` + dense laboratory lane). */
export function DashboardShell({ researcherName, children }: DashboardShellProps) {
  const pathname = usePathname()
  const activeNav = NAV_ITEMS.find((item) => pathname.startsWith(item.href))

  return (
    <SidebarProvider className="min-h-[calc(100dvh-3.5rem)]">
      <Sidebar collapsible="icon" className="top-14 h-[calc(100svh-3.5rem)]">
        <SidebarHeader className="border-sidebar-border border-b px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-sidebar-foreground text-xs tracking-tight group-data-[collapsible=icon]:hidden">
              Laboratório
            </span>
            <Kbd className="group-data-[collapsible=icon]:hidden">Ctrl B</Kbd>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Pesquisa</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  const isActive = pathname.startsWith(item.href)
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                        <Link href={item.href} aria-current={isActive ? 'page' : undefined}>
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

        <SidebarFooter className="border-sidebar-border border-t px-3 py-2.5 group-data-[collapsible=icon]:hidden">
          <p className="truncate font-medium text-sidebar-foreground text-xs">{researcherName}</p>
          <p className="text-[11px] text-muted-foreground">Estudo fatorial 2×2</p>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 bg-background">
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-border border-b bg-card px-4 lg:px-6">
          <SidebarTrigger aria-label="Alternar barra lateral" />
          <Separator orientation="vertical" className="h-4 data-vertical:self-center" />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href="/dashboard/sessions">Dashboard</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              {activeNav && (
                <>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{activeNav.label}</BreadcrumbPage>
                  </BreadcrumbItem>
                </>
              )}
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
