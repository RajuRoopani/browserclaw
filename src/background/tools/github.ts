import { registerTool } from './registry'

async function githubFetch(path: string, options?: RequestInit): Promise<unknown> {
  const stored = await chrome.storage.local.get(['githubToken'])
  const token = stored.githubToken as string | undefined

  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> ?? {}),
    },
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`GitHub API error ${response.status}: ${body}`)
  }

  return response.json()
}

// ── github_get_repo ──────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_get_repo',
    description: 'Get information about a GitHub repository including name, description, stars, language, and topics.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner (username or org)' },
        repo: { type: 'string', description: 'Repository name' },
      },
      required: ['owner', 'repo'],
    },
  },
  async (input) => {
    const data = await githubFetch(`/repos/${input.owner}/${input.repo}`) as Record<string, unknown>
    return {
      name: data.full_name,
      description: data.description,
      stars: data.stargazers_count,
      language: data.language,
      topics: data.topics,
      url: data.html_url,
      defaultBranch: data.default_branch,
      openIssues: data.open_issues_count,
      isPrivate: data.private,
    }
  }
)

// ── github_list_issues ───────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_list_issues',
    description: 'List issues in a GitHub repository.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        state: { type: 'string', description: 'Issue state: open, closed, or all', enum: ['open', 'closed', 'all'] },
        labels: { type: 'string', description: 'Comma-separated list of label names to filter by' },
        per_page: { type: 'number', description: 'Number of results per page (max 100, default 20)' },
      },
      required: ['owner', 'repo'],
    },
  },
  async (input) => {
    const params = new URLSearchParams()
    params.set('state', (input.state as string) ?? 'open')
    if (input.labels) params.set('labels', input.labels as string)
    params.set('per_page', String(input.per_page ?? 20))

    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/issues?${params}`) as Array<Record<string, unknown>>
    return data
      .filter(issue => !issue.pull_request) // exclude PRs from issues endpoint
      .map(issue => ({
        number: issue.number,
        title: issue.title,
        state: issue.state,
        labels: (issue.labels as Array<{ name: string }>).map(l => l.name),
        author: (issue.user as { login: string })?.login,
        createdAt: issue.created_at,
        url: issue.html_url,
        comments: issue.comments,
      }))
  }
)

// ── github_get_issue ─────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_get_issue',
    description: 'Get details of a specific GitHub issue including its body and up to 20 comments.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        number: { type: 'number', description: 'Issue number' },
      },
      required: ['owner', 'repo', 'number'],
    },
  },
  async (input) => {
    const [issue, comments] = await Promise.all([
      githubFetch(`/repos/${input.owner}/${input.repo}/issues/${input.number}`) as Promise<Record<string, unknown>>,
      githubFetch(`/repos/${input.owner}/${input.repo}/issues/${input.number}/comments?per_page=20`) as Promise<Array<Record<string, unknown>>>,
    ])
    return {
      number: issue.number,
      title: issue.title,
      state: issue.state,
      body: issue.body,
      author: (issue.user as { login: string })?.login,
      labels: (issue.labels as Array<{ name: string }>).map(l => l.name),
      createdAt: issue.created_at,
      url: issue.html_url,
      comments: comments.map(c => ({
        author: (c.user as { login: string })?.login,
        body: c.body,
        createdAt: c.created_at,
      })),
    }
  }
)

// ── github_create_issue ──────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_create_issue',
    description: 'Create a new issue in a GitHub repository.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        title: { type: 'string', description: 'Issue title' },
        body: { type: 'string', description: 'Issue body (markdown supported)' },
        labels: { type: 'array', items: { type: 'string' }, description: 'Labels to apply' },
        assignees: { type: 'array', items: { type: 'string' }, description: 'Usernames to assign' },
      },
      required: ['owner', 'repo', 'title'],
    },
  },
  async (input) => {
    const body: Record<string, unknown> = { title: input.title }
    if (input.body) body.body = input.body
    if (input.labels) body.labels = input.labels
    if (input.assignees) body.assignees = input.assignees

    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as Record<string, unknown>

    return {
      number: data.number,
      title: data.title,
      url: data.html_url,
      state: data.state,
    }
  }
)

// ── github_add_comment ───────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_add_comment',
    description: 'Add a comment to an issue or pull request.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        number: { type: 'number', description: 'Issue or PR number' },
        body: { type: 'string', description: 'Comment body (markdown supported)' },
      },
      required: ['owner', 'repo', 'number', 'body'],
    },
  },
  async (input) => {
    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/issues/${input.number}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: input.body }),
    }) as Record<string, unknown>

    return {
      id: data.id,
      url: data.html_url,
      createdAt: data.created_at,
    }
  }
)

// ── github_list_prs ──────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_list_prs',
    description: 'List pull requests in a GitHub repository.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        state: { type: 'string', description: 'PR state: open, closed, or all', enum: ['open', 'closed', 'all'] },
        per_page: { type: 'number', description: 'Number of results per page (max 100, default 20)' },
      },
      required: ['owner', 'repo'],
    },
  },
  async (input) => {
    const params = new URLSearchParams()
    params.set('state', (input.state as string) ?? 'open')
    params.set('per_page', String(input.per_page ?? 20))

    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/pulls?${params}`) as Array<Record<string, unknown>>
    return data.map(pr => ({
      number: pr.number,
      title: pr.title,
      state: pr.state,
      author: (pr.user as { login: string })?.login,
      head: (pr.head as { label: string })?.label,
      base: (pr.base as { label: string })?.label,
      createdAt: pr.created_at,
      url: pr.html_url,
      draft: pr.draft,
    }))
  }
)

// ── github_get_pr ─────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_get_pr',
    description: 'Get details of a specific pull request including its body and list of changed files.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        number: { type: 'number', description: 'Pull request number' },
      },
      required: ['owner', 'repo', 'number'],
    },
  },
  async (input) => {
    const [pr, files] = await Promise.all([
      githubFetch(`/repos/${input.owner}/${input.repo}/pulls/${input.number}`) as Promise<Record<string, unknown>>,
      githubFetch(`/repos/${input.owner}/${input.repo}/pulls/${input.number}/files`) as Promise<Array<Record<string, unknown>>>,
    ])
    return {
      number: pr.number,
      title: pr.title,
      state: pr.state,
      body: pr.body,
      author: (pr.user as { login: string })?.login,
      head: (pr.head as { label: string })?.label,
      base: (pr.base as { label: string })?.label,
      createdAt: pr.created_at,
      url: pr.html_url,
      draft: pr.draft,
      changedFiles: pr.changed_files,
      additions: pr.additions,
      deletions: pr.deletions,
      files: files.map(f => ({
        filename: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
      })),
    }
  }
)

// ── github_create_pr ─────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_create_pr',
    description: 'Create a new pull request in a GitHub repository.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        title: { type: 'string', description: 'PR title' },
        body: { type: 'string', description: 'PR description (markdown supported)' },
        head: { type: 'string', description: 'Branch containing changes (e.g. "feature/my-branch")' },
        base: { type: 'string', description: 'Branch to merge into (e.g. "main")' },
      },
      required: ['owner', 'repo', 'title', 'head', 'base'],
    },
  },
  async (input) => {
    const body: Record<string, unknown> = {
      title: input.title,
      head: input.head,
      base: input.base,
    }
    if (input.body) body.body = input.body

    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/pulls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as Record<string, unknown>

    return {
      number: data.number,
      title: data.title,
      url: data.html_url,
      state: data.state,
    }
  }
)

// ── github_get_file ───────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_get_file',
    description: 'Get the contents of a file from a GitHub repository. Content is truncated to 20,000 characters.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        path: { type: 'string', description: 'File path within the repository (e.g. "README.md" or "src/index.ts")' },
        ref: { type: 'string', description: 'Branch, tag, or commit SHA (defaults to default branch)' },
      },
      required: ['owner', 'repo', 'path'],
    },
  },
  async (input) => {
    const query = input.ref ? `?ref=${input.ref}` : ''
    const data = await githubFetch(`/repos/${input.owner}/${input.repo}/contents/${input.path}${query}`) as Record<string, unknown>

    if (data.type !== 'file') {
      throw new Error(`Path is not a file: ${input.path}`)
    }

    const decoded = atob(String(data.content).replace(/\n/g, ''))
    const truncated = decoded.length > 20000
      ? decoded.slice(0, 20000) + '\n\n[... content truncated ...]'
      : decoded

    return {
      path: data.path,
      sha: data.sha,
      size: data.size,
      content: truncated,
      truncated: decoded.length > 20000,
    }
  }
)

// ── github_search_code ────────────────────────────────────────────────────────
registerTool(
  {
    name: 'github_search_code',
    description: 'Search for code within a GitHub repository. Returns top 10 matches with file path and snippet.',
    input_schema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repository owner' },
        repo: { type: 'string', description: 'Repository name' },
        query: { type: 'string', description: 'Search query (e.g. "useState" or "function authenticate")' },
      },
      required: ['owner', 'repo', 'query'],
    },
  },
  async (input) => {
    const q = encodeURIComponent(`${input.query} repo:${input.owner}/${input.repo}`)
    const data = await githubFetch(`/search/code?q=${q}&per_page=10`) as Record<string, unknown>
    const items = data.items as Array<Record<string, unknown>>

    return {
      totalCount: data.total_count,
      results: items.map(item => ({
        path: item.path,
        url: item.html_url,
        repository: (item.repository as { full_name: string })?.full_name,
      })),
    }
  }
)
