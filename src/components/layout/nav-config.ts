import {
  FileText,
  Film,
  FolderClosed,
  ImageIcon,
  LayoutGrid,
  Package,
  Search,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react"

export type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  /** CSS color for the icon; file-type routes use the file-type palette. */
  color?: string
}

export const PRIMARY_NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/files", label: "My files", icon: FolderClosed, color: "var(--ft-folder)" },
  { href: "/shared", label: "Shared", icon: Users },
]

export const CATEGORY_NAV: NavItem[] = [
  { href: "/files/documents", label: "Documents", icon: FileText, color: "var(--ft-document)" },
  { href: "/files/images", label: "Images", icon: ImageIcon, color: "var(--ft-image)" },
  { href: "/files/media", label: "Media", icon: Film, color: "var(--ft-media)" },
  { href: "/files/other", label: "Other", icon: Package, color: "var(--ft-other)" },
]

export const SECONDARY_NAV: NavItem[] = [
  { href: "/search", label: "Search", icon: Search },
  { href: "/trash", label: "Trash", icon: Trash2 },
]

export const ALL_NAV = [...PRIMARY_NAV, ...CATEGORY_NAV, ...SECONDARY_NAV]

/** Exact match for "/files" so it is not active on /files/images. */
export function isActive(pathname: string, href: string) {
  if (href === "/files") return pathname === "/files" || pathname.startsWith("/files/folder")
  return pathname === href || pathname.startsWith(`${href}/`)
}
