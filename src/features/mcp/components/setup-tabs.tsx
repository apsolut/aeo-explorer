"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { SnippetBlock } from "./snippet-block";

type Snippets = { claudeDesktop: string; claudeCode: string; cursor: string };

const TRIGGER =
  "h-auto min-h-9 flex-none rounded-full px-4 py-1.5 text-sm font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  );
}

export function McpSetupTabs({ endpoint, snippets }: { endpoint: string; snippets: Snippets }) {
  return (
    <Tabs defaultValue="claude" className="gap-4">
      <TabsList className="h-auto w-full max-w-full flex-wrap justify-start gap-1 rounded-[20px] bg-muted p-1 sm:w-fit">
        <TabsTrigger value="claude" className={TRIGGER}>
          Claude Desktop
        </TabsTrigger>
        <TabsTrigger value="cursor" className={TRIGGER}>
          Cursor
        </TabsTrigger>
        <TabsTrigger value="claude-code" className={TRIGGER}>
          Claude Code
        </TabsTrigger>
        <TabsTrigger value="generic" className={TRIGGER}>
          Any MCP client
        </TabsTrigger>
      </TabsList>

      <TabsContent value="claude" className="flex flex-col gap-4">
        <Steps
          items={[
            "Open Claude → Settings → Connectors → Add custom connector.",
            "Paste the endpoint URL above and save.",
            "Sign in once in the browser window that opens. Claude remembers the connection.",
          ]}
        />
        <SnippetBlock
          label="Or add it to claude_desktop_config.json (uses the mcp-remote bridge)"
          value={snippets.claudeDesktop}
        />
      </TabsContent>

      <TabsContent value="cursor" className="flex flex-col gap-4">
        <Steps
          items={[
            "Open Cursor → Settings → MCP → Add new MCP server, or edit ~/.cursor/mcp.json.",
            "Paste the snippet below and save.",
            "Click Connect next to aeo-explorer and sign in once in your browser.",
          ]}
        />
        <SnippetBlock label="~/.cursor/mcp.json" value={snippets.cursor} />
      </TabsContent>

      <TabsContent value="claude-code" className="flex flex-col gap-4">
        <Steps
          items={[
            "Run the command below in your terminal.",
            "Start Claude Code, type /mcp and pick aeo-explorer to sign in.",
          ]}
        />
        <SnippetBlock label="Terminal" value={snippets.claudeCode} />
      </TabsContent>

      <TabsContent value="generic" className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          ChatGPT (custom connectors) and any other client that speaks MCP over HTTP works the same
          way. Use these settings:
        </p>
        <dl className="grid gap-3 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <dt className="font-semibold">Transport</dt>
          <dd className="text-muted-foreground">Streamable HTTP</dd>
          <dt className="font-semibold">Server URL</dt>
          <dd className="min-w-0 break-all font-mono text-[13px] text-muted-foreground">
            {endpoint}
          </dd>
          <dt className="font-semibold">Authentication</dt>
          <dd className="text-muted-foreground">
            OAuth 2.1 with PKCE and dynamic client registration. Your client finds it on its own via
            the discovery documents below.
          </dd>
        </dl>
      </TabsContent>
    </Tabs>
  );
}
