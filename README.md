Company Docs MCP Server
A custom MCP server that provides read-only access to your company's internal repositories, documentation, and code examples.
Features

🔍 Search Code: Find code examples across all indexed repositories
📄 Get Files: Retrieve full file contents
📚 Search Docs: Search documentation files and READMEs
🗂️ Browse Repos: Navigate repository structure
🔐 Read-Only Access: Safe, no write operations

Setup
1. Installation
bash# Clone or create the project
mkdir company-docs-mcp-server
cd company-docs-mcp-server

# Copy the index.ts file to src/index.ts
mkdir src
# (paste the TypeScript code into src/index.ts)

# Copy package.json and tsconfig.json

# Install dependencies
npm install
2. GitHub Token Setup
Create a GitHub Personal Access Token with read-only access:

Go to GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)
Generate new token with these scopes:

repo (for private repos) OR public_repo (for public only)


Copy the token

3. Configuration
Create a .env file (don't commit this!):
bashGITHUB_TOKEN=your_github_token_here
GITHUB_ORG=your-company-org-name
Edit src/index.ts and update the INDEXED_REPOS array with your company repositories:
typescriptconst INDEXED_REPOS = [
  "your-api-repo",
  "your-frontend-repo",
  "your-docs-repo",
  // Add all repos you want to index
];
4. Build
bashnpm run build
5. Configure in Claude Desktop
Edit your Claude Desktop config file:
macOS: ~/Library/Application Support/Claude/claude_desktop_config.json
Windows: %APPDATA%/Claude/claude_desktop_config.json
Add this configuration:
json{
  "mcpServers": {
    "company-docs": {
      "command": "node",
      "args": ["/absolute/path/to/company-docs-mcp-server/dist/index.js"],
      "env": {
        "GITHUB_TOKEN": "your_github_token_here",
        "GITHUB_ORG": "your-company-org"
      }
    }
  }
}
6. Restart Claude Desktop
Restart Claude Desktop to load the MCP server.
Usage Examples
Once configured, you can ask Claude:

"Search our codebase for authentication examples"
"Show me the README from our design-system repo"
"Find React components in the shared-components repo"
"Get the content of src/utils/api.ts from internal-api"
"Browse the docs folder in our platform-core repo"
"Search our documentation for deployment guides"

Available Tools
search_code
Search for code across repositories
query: "authentication middleware"
repos: ["api-backend"] (optional)
get_file
Get full file content
repo: "design-system"
path: "src/components/Button.tsx"
search_docs
Search documentation files
query: "API authentication"
get_readme
Get repository README
repo: "internal-api"
list_repos
List all indexed repositories
browse_repo
Browse repository structure
repo: "platform-core"
path: "src/utils" (optional)
Security Notes

✅ Read-only access (no write operations)
✅ Token stored locally (not shared)
✅ All users with MCP access see same repos
⚠️ Ensure your GitHub token has minimal required permissions
⚠️ Don't commit .env or config files with tokens

Customization Ideas

Add rate limiting/caching to avoid GitHub API limits
Index specific file types (e.g., only .ts, .tsx files)
Add semantic search using embeddings
Cache repository content locally for faster access
Add version/branch support to query specific versions
Filter by tags or file patterns

Troubleshooting
"Authentication failed"

Check your GitHub token is valid
Ensure token has correct scopes

"Repository not found"

Verify organization name is correct
Check repository names in INDEXED_REPOS array
Ensure token has access to the repos

"Rate limit exceeded"

GitHub API has rate limits (5000 requests/hour for authenticated)
Consider adding caching or request throttling

Advanced: Add GitLab/Bitbucket Support
To support other Git providers, replace Octokit with:

GitLab: @gitbeaker/rest
Bitbucket: bitbucket npm package
Azure DevOps: azure-devops-node-api

The tool structure remains the same, just change the API client implementation.
