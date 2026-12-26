'use client'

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
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { DashboardSidebar, NAV_ITEMS } from './dashboard-sidebar'

interface DashboardShellProps {
  researcherName: string
  children: ReactNode
}

/** Collapsible researcher workspace shell (`Sidebar` + `Breadcrumb` + dense laboratory lane). */
export function DashboardShell({ researcherName, children }: DashboardShellProps) {
  const pathname = usePathname()
  const activeNav = NAV_ITEMS.find((item) => pathname.startsWith(item.href))

  return (
    <SidebarProvider>
      <DashboardSidebar researcherName={researcherName} activeHref={activeNav?.href} />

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
