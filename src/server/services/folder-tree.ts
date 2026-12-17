import type { FolderRecord } from "../adapters/types"

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

/** In-memory view of one owner's folders for path, cycle and cascade questions. */
export class FolderTree {
  readonly byId: Map<string, FolderRecord>
  private children = new Map<string | null, FolderRecord[]>()

  constructor(folders: FolderRecord[]) {
    this.byId = new Map(folders.map((f) => [f.id, f]))
    for (const folder of folders) {
      const siblings = this.children.get(folder.parentId) ?? []
      siblings.push(folder)
      this.children.set(folder.parentId, siblings)
    }
    for (const list of this.children.values()) list.sort((a, b) => collator.compare(a.name, b.name))
  }

  get(id: string) {
    return this.byId.get(id)
  }

  childrenOf(parentId: string | null) {
    return this.children.get(parentId) ?? []
  }

  /** Root-first ancestors of `id`, including it. Stops on a missing parent or a loop. */
  pathTo(id: string): FolderRecord[] {
    const path: FolderRecord[] = []
    const seen = new Set<string>()
    let current = this.byId.get(id)
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      path.unshift(current)
      current = current.parentId ? this.byId.get(current.parentId) : undefined
    }
    return path
  }

  /** Every folder below `id` (not including it), depth first. */
  descendantsOf(id: string): FolderRecord[] {
    const out: FolderRecord[] = []
    const stack = [...this.childrenOf(id)]
    const seen = new Set<string>([id])
    while (stack.length) {
      const folder = stack.pop()!
      if (seen.has(folder.id)) continue
      seen.add(folder.id)
      out.push(folder)
      stack.push(...this.childrenOf(folder.id))
    }
    return out
  }

  isSelfOrDescendant(candidateId: string, ancestorId: string) {
    return this.pathTo(candidateId).some((f) => f.id === ancestorId)
  }

  /** Trashed itself, or inside a trashed folder. */
  isHidden(id: string) {
    return this.pathTo(id).some((f) => f.trashedAt !== null)
  }

  depthOf(id: string) {
    return this.pathTo(id).length
  }

  /** Depth of the deepest branch under `id`, counting `id` as 1. */
  heightOf(id: string): number {
    const kids = this.childrenOf(id)
    return 1 + (kids.length ? Math.max(...kids.map((k) => this.heightOf(k.id))) : 0)
  }

  /** "My files / Projects / Q4 planning" style label for a folder id (null = root). */
  locationOf(folderId: string | null) {
    if (!folderId) return "My files"
    return ["My files", ...this.pathTo(folderId).map((f) => f.name)].join(" / ")
  }

  /** Live folders in tree order, for pickers. */
  flatten(): { folder: FolderRecord; depth: number }[] {
    const out: { folder: FolderRecord; depth: number }[] = []
    const walk = (parentId: string | null, depth: number) => {
      for (const folder of this.childrenOf(parentId)) {
        if (folder.trashedAt !== null) continue
        out.push({ folder, depth })
        walk(folder.id, depth + 1)
      }
    }
    walk(null, 0)
    return out
  }
}
