"use client"
// Role switcher. The desk has two roles: the agent (maker) who works tickets, and the team lead
// (checker) who approves high-value resolutions. Switching sets a cookie the API reads.
import { useRouter } from "next/navigation"
import { CheckIcon, ChevronsUpDownIcon, ShieldCheckIcon, UserRoundIcon } from "lucide-react"
import { toast } from "sonner"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { ROLE_PEOPLE, setRole, useRole, type Role } from "@/hooks/use-role"

const initials = (name: string) => name.split(" ").slice(0, 2).map((p) => p[0]).join("")

export function NavUser() {
  const { isMobile } = useSidebar()
  const role = useRole()
  const router = useRouter()
  const me = ROLE_PEOPLE[role]

  const pick = (r: Role) => {
    if (r === role) return
    setRole(r)
    router.refresh()
    toast.success(`Now acting as ${ROLE_PEOPLE[r].name}`, { description: r === "checker" ? "You can approve or reject resolutions worth ₹10,000 or more." : "You can work and resolve tickets." })
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" data-testid="role-switcher" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
              <Avatar className="h-8 w-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-primary/15 text-primary">{initials(me.name)}</AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium" data-testid="current-actor">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">{me.title}</span>
              </div>
              <ChevronsUpDownIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-60 rounded-lg" side={isMobile ? "bottom" : "right"} align="end" sideOffset={4}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Act as (demo, no login)</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => pick("agent")} data-testid="role-agent">
              <UserRoundIcon /> Mahima R · Operations Associate
              {role === "agent" && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => pick("checker")} data-testid="role-checker">
              <ShieldCheckIcon /> Divya N · Team Lead (checker)
              {role === "checker" && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-xs text-muted-foreground">Maker-checker: nobody can approve their own work.</p>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
