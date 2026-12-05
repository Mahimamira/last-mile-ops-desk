"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  BadgeIndianRupeeIcon, ChartNoAxesCombinedIcon, FileCheck2Icon, FileSpreadsheetIcon, InboxIcon,
  LayoutDashboardIcon, PackageIcon, ScrollTextIcon, TruckIcon,
} from "lucide-react"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar"

export const NAV = [
  {
    label: "Daily work", items: [
      { title: "Overview", url: "/", icon: LayoutDashboardIcon },
      { title: "Work queue", url: "/queue", icon: InboxIcon },
      { title: "Orders", url: "/orders", icon: PackageIcon },
    ],
  },
  {
    label: "Checks", items: [
      { title: "Seller file upload", url: "/upload", icon: FileSpreadsheetIcon },
      { title: "Invoice check (OCR)", url: "/documents", icon: FileCheck2Icon },
      { title: "COD reconciliation", url: "/reconciliation", icon: BadgeIndianRupeeIcon },
    ],
  },
  {
    label: "Analysis", items: [
      { title: "Insights (2025)", url: "/insights", icon: ChartNoAxesCombinedIcon },
      { title: "Reports & audit", url: "/reports", icon: ScrollTextIcon },
    ],
  },
] as const

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="data-[slot=sidebar-menu-button]:p-1.5!">
              <Link href="/">
                <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <TruckIcon className="size-4!" />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-semibold">Last Mile Ops Desk</span>
                  <span className="text-xs text-muted-foreground">Kaveri Retail · demo</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = item.url === "/" ? pathname === "/" : pathname.startsWith(item.url)
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <Link href={item.url} data-testid={`nav-${item.url === "/" ? "overview" : item.url.slice(1)}`}>
                          <item.icon />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 text-xs leading-relaxed text-muted-foreground">
          All orders, people and money here are simulated. No real customer data.
        </p>
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  )
}
