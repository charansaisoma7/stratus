"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ChevronDown, Copy, Link2, Link2Off, UserPlus, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/format"
import type { Result } from "@/lib/result"
import { DEFAULT_LINK_EXPIRY, LINK_EXPIRIES } from "@/lib/validation/shares"
import {
  createLinkAction,
  getSharingAction,
  removePersonAction,
  revokeLinkAction,
  setLinkExpiryAction,
  sharePersonAction,
} from "@/server/actions/shares"
import type { FileItem, FileSharing, LinkExpiry } from "@/types/domain"

import { initials } from "../layout/user-menu"

const sharingKey = (fileId: string) => ["sharing", fileId] as const

function ExpiryMenu({
  label,
  value,
  onSelect,
  disabled,
}: {
  label: string
  value?: LinkExpiry
  onSelect: (expiry: LinkExpiry) => void
  disabled?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="lg" disabled={disabled}>
          {label}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuLabel>Link works for</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onSelect(v as LinkExpiry)}>
          {Object.entries(LINK_EXPIRIES).map(([key, { label: text }]) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {text}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SharingBody({ file, sharing }: { file: FileItem; sharing: FileSharing }) {
  const queryClient = useQueryClient()
  const [pending, startTransition] = useTransition()
  const [email, setEmail] = useState("")
  const [emailError, setEmailError] = useState<string | null>(null)
  const [expiry, setExpiry] = useState<LinkExpiry>(DEFAULT_LINK_EXPIRY)
  const [copied, setCopied] = useState(false)
  const linkInput = useRef<HTMLInputElement>(null)

  /** Run an action that returns the new sharing state, and show it. */
  function apply(action: () => Promise<Result<FileSharing>>, success: string) {
    startTransition(async () => {
      const result = await action()
      if (result.ok) {
        queryClient.setQueryData(sharingKey(file.id), result.data)
        toast.success(success)
      } else {
        toast.error(result.error.message)
      }
    })
  }

  function addPerson(event: React.FormEvent) {
    event.preventDefault()
    const address = email.trim()
    if (!address) {
      setEmailError("Enter an email address.")
      return
    }
    startTransition(async () => {
      const result = await sharePersonAction({ fileId: file.id, email: address })
      if (result.ok) {
        queryClient.setQueryData(sharingKey(file.id), result.data)
        setEmail("")
        setEmailError(null)
        toast.success(`Shared with ${address.toLowerCase()}`)
      } else {
        setEmailError(result.error.fieldErrors?.email?.[0] ?? result.error.message)
      }
    })
  }

  function removePerson(id: string, address: string) {
    startTransition(async () => {
      const result = await removePersonAction({ id })
      if (result.ok) {
        queryClient.setQueryData<FileSharing>(sharingKey(file.id), (old) =>
          old ? { ...old, people: old.people.filter((p) => p.id !== id) } : old,
        )
        toast.success(`${address} can no longer open it`)
      } else {
        toast.error(result.error.message)
      }
    })
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      toast.success("Link copied")
    } catch {
      linkInput.current?.select()
      toast.error("Couldn't copy. The link is selected: press Ctrl C to copy it.")
    }
  }

  const { people, link } = sharing

  return (
    <div className="grid gap-6">
      <section aria-labelledby="share-people" className="grid gap-3">
        <h3 id="share-people" className="text-sm font-medium">
          People
        </h3>
        <form onSubmit={addPerson} noValidate className="grid gap-2">
          <Label htmlFor="share-email" className="sr-only">
            Email address
          </Label>
          <div className="flex gap-2">
            <Input
              id="share-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (emailError) setEmailError(null)
              }}
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "share-email-error" : "share-email-hint"}
              className="h-10"
            />
            <Button type="submit" size="lg" disabled={pending}>
              <UserPlus aria-hidden />
              Share
            </Button>
          </div>
          {emailError ? (
            <p id="share-email-error" className="text-sm text-destructive">
              {emailError}
            </p>
          ) : (
            <p id="share-email-hint" className="text-xs text-muted-foreground">
              They can view and download it after signing in with this address.
            </p>
          )}
        </form>

        {people.length === 0 ? (
          <p className="text-sm text-muted-foreground">Only you can open this file.</p>
        ) : (
          <ul aria-label="People with access" className="grid max-h-56 gap-1 overflow-y-auto">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-3 rounded-lg py-1.5">
                <Avatar className="size-8">
                  <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary">
                    {initials(person.name ?? person.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{person.name ?? person.email}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {person.name ? person.email : "No account yet"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={pending}
                  onClick={() => removePerson(person.id, person.email)}
                  aria-label={`Remove access for ${person.email}`}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Separator />

      <section aria-labelledby="share-link" className="grid gap-3">
        <h3 id="share-link" className="text-sm font-medium">
          Public link
        </h3>
        {!link ? (
          <>
            <p className="text-sm text-muted-foreground">
              Anyone with the link can view and download this file until the link expires. No
              sign-in needed.
            </p>
            <div className="flex flex-wrap gap-2">
              <ExpiryMenu
                label={`Works for ${LINK_EXPIRIES[expiry].label}`}
                value={expiry}
                onSelect={setExpiry}
                disabled={pending}
              />
              <Button
                size="lg"
                disabled={pending}
                onClick={() =>
                  apply(() => createLinkAction({ fileId: file.id, expiry }), "Link created")
                }
              >
                <Link2 aria-hidden />
                Create link
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-2">
              <Label htmlFor="share-link-url" className="sr-only">
                Link
              </Label>
              <Input
                ref={linkInput}
                id="share-link-url"
                readOnly
                value={link.url}
                onFocus={(e) => e.currentTarget.select()}
                className="h-10 font-mono text-xs"
                disabled={link.expired}
              />
              <Button
                size="lg"
                variant={link.expired ? "outline" : "default"}
                disabled={link.expired}
                onClick={() => copyLink(link.url)}
              >
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p
              className={
                link.expired ? "text-sm text-destructive" : "text-sm text-muted-foreground"
              }
            >
              {link.expired
                ? `Expired ${formatDateTime(link.expiresAt)}. Extend it to make the same link work again.`
                : `Works until ${formatDateTime(link.expiresAt)}.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <ExpiryMenu
                label={link.expired ? "Extend link" : "Change expiry"}
                onSelect={(next) =>
                  apply(
                    () => setLinkExpiryAction({ id: link.id, expiry: next }),
                    `Link now works for ${LINK_EXPIRIES[next].label}`,
                  )
                }
                disabled={pending}
              />
              <Button
                variant="ghost"
                size="lg"
                className="text-destructive hover:text-destructive"
                disabled={pending}
                onClick={() => apply(() => revokeLinkAction({ id: link.id }), "Link revoked")}
              >
                <Link2Off aria-hidden />
                Revoke link
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

export function ShareDialog({
  file,
  onOpenChange,
}: {
  file: FileItem | null
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: sharingKey(file?.id ?? ""),
    queryFn: async () => {
      const result = await getSharingAction({ fileId: file!.id })
      if (!result.ok) throw new Error(result.error.message)
      return result.data
    },
    enabled: !!file,
    staleTime: 0,
  })

  return (
    <Dialog
      open={!!file}
      onOpenChange={(open) => {
        onOpenChange(open)
        // Update "shared" badges and the Shared page.
        if (!open) router.refresh()
      }}
    >
      {file && (
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="[overflow-wrap:anywhere]">Share {file.name}</DialogTitle>
            <DialogDescription>
              Give people access by email, or create a link that expires.
            </DialogDescription>
          </DialogHeader>
          {isPending ? (
            <div className="grid gap-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-16" />
              <Skeleton className="h-10" />
            </div>
          ) : isError ? (
            <div className="grid justify-items-start gap-3">
              <p className="text-sm text-destructive">Sharing settings couldn&apos;t be loaded.</p>
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <SharingBody file={file} sharing={data} />
          )}
        </DialogContent>
      )}
    </Dialog>
  )
}
