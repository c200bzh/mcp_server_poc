import { randomUUID } from "node:crypto";
import express, { Request, Response, NextFunction } from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  isInitializeRequest,
} from "@modelcontextprotocol/sdk/types.js";
import { Octokit } from "@octokit/rest";

// Configuration
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const GITHUB_ORG = process.env.GITHUB_ORG || "status-im";
const PORT = parseInt(process.env.PORT || "3000", 10);

// API Key for authentication - users you want to allow should have this key
const API_KEY = process.env.API_KEY || "your-secret-api-key";

// Repositories to index (add your company repos here)
const INDEXED_REPOS = ["status-app"];

const octokit = new Octokit({ auth: GITHUB_TOKEN });

// Helper function to search code across repos
async function searchCode(query: string, repos?: string[]): Promise<any[]> {
  const reposToSearch = repos || INDEXED_REPOS;
  const results = [];

  for (const repo of reposToSearch) {
    try {
      const searchQuery = `${query} repo:${GITHUB_ORG}/${repo}`;
      const response = await octokit.rest.search.code({
        q: searchQuery,
        per_page: 10,
      });

      for (const item of response.data.items) {
        results.push({
          repo: repo,
          path: item.path,
          url: item.html_url,
          score: item.score,
        });
      }
    } catch (error) {
      console.error(`Error searching ${repo}:`, error);
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 20);
}

// Helper function to get file content
async function getFileContent(repo: string, path: string): Promise<string> {
  try {
    const response = await octokit.rest.repos.getContent({
      owner: GITHUB_ORG,
      repo: repo,
      path: path,
    });

    if ("content" in response.data) {
      return Buffer.from(response.data.content, "base64").toString("utf-8");
    }
    return "File content not available";
  } catch (error) {
    throw new Error(`Failed to fetch file: ${error}`);
  }
}

// Helper function to search documentation files
async function searchDocs(query: string): Promise<any[]> {
  const results = [];

  for (const repo of INDEXED_REPOS) {
    try {
      const searchQuery = `${query} repo:${GITHUB_ORG}/${repo} path:docs OR path:README extension:md`;
      const response = await octokit.rest.search.code({
        q: searchQuery,
        per_page: 5,
      });

      for (const item of response.data.items) {
        results.push({
          repo: repo,
          path: item.path,
          url: item.html_url,
          type: "documentation",
        });
      }
    } catch (error) {
      console.error(`Error searching docs in ${repo}:`, error);
    }
  }

  return results;
}

// Helper function to list repository structure
async function listRepoStructure(
  repo: string,
  path: string = ""
): Promise<any[]> {
  try {
    const response = await octokit.rest.repos.getContent({
      owner: GITHUB_ORG,
      repo: repo,
      path: path,
    });

    if (Array.isArray(response.data)) {
      return response.data.map((item) => ({
        name: item.name,
        path: item.path,
        type: item.type,
        url: item.html_url,
      }));
    }
    return [];
  } catch (error) {
    throw new Error(`Failed to list repository structure: ${error}`);
  }
}

// Helper function to get README
async function getReadme(repo: string): Promise<string> {
  try {
    const response = await octokit.rest.repos.getReadme({
      owner: GITHUB_ORG,
      repo: repo,
    });

    return Buffer.from(response.data.content, "base64").toString("utf-8");
  } catch (error) {
    throw new Error(`Failed to fetch README: ${error}`);
  }
}

// Create MCP server instance
function createMcpServer(): Server {
  const server = new Server(
    {
      name: "company-docs-mcp",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // List available tools
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: "search_code",
          description:
            "Search for code examples across company repositories. Returns file paths and URLs to relevant code.",
          inputSchema: {
            type: "object",
            properties: {
              query: {
                type: "string",
                description:
                  "Search query (e.g., 'authentication hook', 'API client')",
              },
              repos: {
                type: "array",
                items: { type: "string" },
                description: "Optional: Specific repositories to search",
              },
            },
            required: ["query"],
          },
        },
        {
          name: "get_file",
          description:
            "Get the full content of a specific file from a repository.",
          inputSchema: {
            type: "object",
            properties: {
              repo: {
                type: "string",
                description: "Repository name",
              },
              path: {
                type: "string",
                description: "File path within the repository",
              },
            },
            required: ["repo", "path"],
          },
        },
        {
          name: "search_docs",
          description:
            "Search documentation files (README, docs folder) across repositories.",
          inputSchema: {
            type: "object",
            properties: {
              query: {
                type: "string",
                description: "Documentation search query",
              },
            },
            required: ["query"],
          },
        },
        {
          name: "get_readme",
          description: "Get the README.md content from a specific repository.",
          inputSchema: {
            type: "object",
            properties: {
              repo: {
                type: "string",
                description: "Repository name",
              },
            },
            required: ["repo"],
          },
        },
        {
          name: "list_repos",
          description: "List all indexed company repositories.",
          inputSchema: {
            type: "object",
            properties: {},
          },
        },
        {
          name: "browse_repo",
          description: "Browse the file structure of a repository.",
          inputSchema: {
            type: "object",
            properties: {
              repo: {
                type: "string",
                description: "Repository name",
              },
              path: {
                type: "string",
                description: "Path within repository (leave empty for root)",
              },
            },
            required: ["repo"],
          },
        },
      ],
    };
  });

  // Handle tool calls
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const { name, arguments: args } = request.params;

      if (!args) {
        throw new Error("No arguments provided");
      }

      switch (name) {
        case "search_code": {
          const query = String(args.query);
          const repos = args.repos as string[] | undefined;
          const results = await searchCode(query, repos);

          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(results, null, 2),
              },
            ],
          };
        }

        case "get_file": {
          const repo = String(args.repo);
          const path = String(args.path);
          const content = await getFileContent(repo, path);

          return {
            content: [
              {
                type: "text",
                text: `File: ${repo}/${path}\n\n${content}`,
              },
            ],
          };
        }

        case "search_docs": {
          const query = String(args.query);
          const results = await searchDocs(query);

          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(results, null, 2),
              },
            ],
          };
        }

        case "get_readme": {
          const repo = String(args.repo);
          const content = await getReadme(repo);

          return {
            content: [
              {
                type: "text",
                text: `README for ${repo}:\n\n${content}`,
              },
            ],
          };
        }

        case "list_repos": {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    organization: GITHUB_ORG,
                    repositories: INDEXED_REPOS,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "browse_repo": {
          const repo = String(args.repo);
          const path = (args.path as string) || "";
          const structure = await listRepoStructure(repo, path);

          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(structure, null, 2),
              },
            ],
          };
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

// API Key authentication middleware
function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return;
  }

  const token = authHeader.substring(7);
  if (token !== API_KEY) {
    res.status(403).json({ error: "Invalid API key" });
    return;
  }

  next();
}

// Store active transports by session ID
const transports: Record<string, StreamableHTTPServerTransport> = {};

// Create Express app
const app = express();
app.use(express.json());

// Health check endpoint (no auth required)
app.get("/health", (_req, res) => {
  res.json({ status: "ok", server: "company-docs-mcp" });
});

// MCP POST endpoint - handles messages and new connections
app.post("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  try {
    let transport: StreamableHTTPServerTransport;

    if (sessionId && transports[sessionId]) {
      // Reuse existing transport
      transport = transports[sessionId];
    } else if (!sessionId && isInitializeRequest(req.body)) {
      // New initialization request
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSessionId) => {
          console.log(`Session initialized: ${newSessionId}`);
          transports[newSessionId] = transport;
        },
      });

      // Clean up when transport closes
      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid && transports[sid]) {
          console.log(`Session closed: ${sid}`);
          delete transports[sid];
        }
      };

      // Connect to MCP server
      const server = createMcpServer();
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    } else {
      res.status(400).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Bad Request: No valid session ID provided",
        },
        id: null,
      });
      return;
    }

    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

// MCP GET endpoint - handles SSE streams
app.get("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  if (!sessionId || !transports[sessionId]) {
    res.status(400).send("Invalid or missing session ID");
    return;
  }

  const transport = transports[sessionId];
  await transport.handleRequest(req, res);
});

// MCP DELETE endpoint - handles session termination
app.delete("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  if (!sessionId || !transports[sessionId]) {
    res.status(400).send("Invalid or missing session ID");
    return;
  }

  const transport = transports[sessionId];
  await transport.handleRequest(req, res);
});

// Start server
app.listen(PORT, () => {
  console.log(`
🚀 Company Docs MCP Server running!

   URL: http://localhost:${PORT}/mcp
   Health: http://localhost:${PORT}/health

   Authentication: Bearer token required
   Set API_KEY environment variable to change the key

   Environment variables:
   - PORT: ${PORT}
   - API_KEY: ${API_KEY === "your-secret-api-key" ? "(using default - CHANGE THIS!)" : "(configured)"}
   - GITHUB_TOKEN: ${GITHUB_TOKEN ? "(configured)" : "(not set)"}
   - GITHUB_ORG: ${GITHUB_ORG}
  `);
});

// Handle shutdown
process.on("SIGINT", async () => {
  console.log("\nShutting down...");
  for (const sessionId in transports) {
    try {
      await transports[sessionId].close();
      delete transports[sessionId];
    } catch (error) {
      console.error(`Error closing session ${sessionId}:`, error);
    }
  }
  process.exit(0);
});
