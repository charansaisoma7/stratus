/** URL helpers shared by server and client components. */

export const folderHref = (id: string) => `/files/folder/${encodeURIComponent(id)}`

/** A file opens in its folder with the preview showing. */
export const fileHref = (file: { id: string; folderId: string | null }) =>
  `${file.folderId ? folderHref(file.folderId) : "/files"}?file=${encodeURIComponent(file.id)}`

export const contentUrl = (file: { id: string }, download = false) =>
  `/api/files/${encodeURIComponent(file.id)}/content${download ? "?download=1" : ""}`
