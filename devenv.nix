{
  pkgs,
  lib,
  config,
  inputs,
  ...
}:
{
  imports = [ ./opencode.nix ];

  env.PROJECT_NAME = "ChatMate";
  env.STOCKFISH_BIN = "${pkgs.stockfish}/bin/stockfish";
  env.OLLAMA_PORT = "11435";

  packages = with pkgs; [
    nodejs
    nodePackages.pnpm
    stockfish
    ollama
    cloudflared

    svelte-language-server
    typescript-language-server
  ];

  dotenv.enable = true;

  scripts.dev.exec = "pnpm run dev --host";
  processes.dev.exec = "pnpm run dev --host";
  processes.ollama-public.exec = "OLLAMA_HOST=0.0.0.0:$OLLAMA_PORT OLLAMA_ORIGINS=https://arunoruto.github.io,http://localhost:5173,http://127.0.0.1:5173 ollama serve";
  processes.ollama-tunnel.exec = "cloudflared tunnel --url http://127.0.0.1:$OLLAMA_PORT";

  enterShell = ''
    echo "♟️ Welcome to the $PROJECT_NAME development environment!"
    echo "Node version: $(node -v)"
    echo "pnpm version: $(pnpm -v)"
  '';

  opencode =
    let
      svelte = pkgs.fetchFromGitHub {
        owner = "sveltejs";
        repo = "ai-tools";
        tag = "@sveltejs/opencode@0.1.6";
        hash = "sha256-F09mWlqYlcDX4RAUUNwJnHUudAFxoerWHcf8XXjdiRM=";
      };
    in
    {
      enable = true;
      settings = {
        mcp = {
          svelte = {
            enabled = true;
            type = "remote";
            url = "https://mcp.svelte.dev/mcp";
          };
          devenv = {
            enabled = true;
            type = "remote";
            url = "https://mcp.devenv.sh";
          };
        };
      };
      agents =
        let
          agentsDir = "${svelte}/plugins/claude/svelte/agents";
          agentNames = lib.attrsets.mapAttrsToList (n: v: lib.strings.removeSuffix ".md" n) (
            lib.attrsets.filterAttrs (n: v: v == "regular") (builtins.readDir agentsDir)
          );
        in
        lib.genAttrs agentNames (name: /. + builtins.unsafeDiscardStringContext "${agentsDir}/${name}.md");
      skills =
        let
          skillsDir = "${svelte}/plugins/claude/svelte/skills";
          skillNames = lib.attrsets.mapAttrsToList (n: v: n) (
            lib.attrsets.filterAttrs (n: v: v == "directory") (builtins.readDir skillsDir)
          );
        in
        lib.genAttrs skillNames (name: "${skillsDir}/${name}/");
    };
}
