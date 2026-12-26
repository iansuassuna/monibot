import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import type { ReactNode } from 'react'
import { SiteHeader } from '@/components/layout/site-header'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { QueryProvider } from '@/providers/query-provider'
import './globals.css'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement,m=document.querySelector('meta[name="color-scheme"]'),p=localStorage.getItem('monibot-theme'),sys=window.matchMedia('(prefers-color-scheme: dark)').matches;d.classList.remove('light','dark');if(p==='light'){d.classList.add('light');if(m)m.setAttribute('content','light');}else if(p==='dark'){d.classList.add('dark');if(m)m.setAttribute('content','dark');}else{if(sys)d.classList.add('dark');if(m)m.setAttribute('content','light dark');}}catch(e){}})();`

export const metadata: Metadata = {
  title: { default: 'MoniBot', template: '%s · MoniBot' },
  description: 'Monitor virtual inteligente para Fundamentos de Programação',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static inline anti-FOUC theme initializer before first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <QueryProvider>
          <TooltipProvider>
            <SiteHeader />
            {children}
            <Toaster />
          </TooltipProvider>
        </QueryProvider>
      </body>
    </html>
  )
}
