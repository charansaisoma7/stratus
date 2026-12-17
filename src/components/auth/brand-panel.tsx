"use client"

import { motion } from "framer-motion"
import { FileText, Film, ImageIcon, type LucideIcon } from "lucide-react"

import { Logo } from "@/components/brand/logo"

const SAMPLE_FILES: {
  name: string
  size: string
  icon: LucideIcon
  color: string
  offset: string
}[] = [
  {
    name: "Q4 roadmap.pdf",
    size: "2.4 MB",
    icon: FileText,
    color: "var(--ft-document)",
    offset: "ml-16",
  },
  {
    name: "Lisbon sunset.jpg",
    size: "4.1 MB",
    icon: ImageIcon,
    color: "var(--ft-image)",
    offset: "ml-0",
  },
  {
    name: "Interview cut.mp4",
    size: "182 MB",
    icon: Film,
    color: "var(--ft-media)",
    offset: "ml-10",
  },
]

/** Left half of the auth screens: three files settle into layers, once. */
export function BrandPanel() {
  return (
    <div className="flex h-full flex-col justify-between p-10 xl:p-14">
      <Logo />

      <div className="max-w-md">
        <h1 className="text-5xl leading-[1.05] font-semibold text-balance xl:text-6xl">
          All your files, one place to find them.
        </h1>
        <p className="mt-6 text-lg text-muted-foreground">
          Upload anything, sort it into folders, and share it with a link that expires when you say.
        </p>
      </div>

      <ul aria-hidden className="flex max-w-md flex-col gap-4">
        {SAMPLE_FILES.map((file, i) => (
          <motion.li
            key={file.name}
            initial={{ opacity: 0, x: -32 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + i * 0.12, type: "spring", stiffness: 140, damping: 20 }}
            className={`${file.offset} flex items-center gap-4 rounded-2xl glass px-4 py-3`}
          >
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                background: `color-mix(in oklab, ${file.color} 16%, transparent)`,
                color: file.color,
              }}
            >
              <file.icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-sm text-muted-foreground tabular-nums">{file.size}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}
