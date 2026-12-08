/**
 * The link to the exact public source code a deployment runs: the commit it
 * was built from in the configured repository, or the repository itself when
 * the commit is unknown.
 */
export type SourceCodeLink = {
  href: string
  /**
   * Short commit SHA, if known.
   */
  shortCommit?: string
}

const COMMIT_SHA = /^[0-9a-f]{7,64}$/i

/**
 * Whether a value looks like a git commit SHA.
 */
export const isCommitSha = (value?: string | null): value is string =>
  !!value && COMMIT_SHA.test(value.trim())

/**
 * Build the source code link. Commit links use the GitHub and Gitea style
 * `<repository>/tree/<commit>` path.
 */
export const getSourceCodeLink = ({
  repositoryUrl,
  commit,
}: {
  repositoryUrl: string
  commit?: string | null
}): SourceCodeLink => {
  const repository = repositoryUrl.replace(/\/+$/, '')
  if (!isCommitSha(commit)) {
    return { href: repository }
  }
  const sha = commit.trim().toLowerCase()
  return {
    href: `${repository}/tree/${sha}`,
    shortCommit: sha.slice(0, 7),
  }
}
