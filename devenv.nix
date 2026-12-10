{ pkgs, config, ... }:
let
  supabase-cli = import ./nix/supabase-cli.nix { inherit pkgs; };
  cf = import ./nix/cf { inherit pkgs; };
in
{
  packages = [
    supabase-cli
    cf # Cloudflare CLI, pinned
    pkgs.deno # edge functions tooling
    pkgs.postgresql_17 # psql
    pkgs.jq
    pkgs.secretspec
  ];

  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_22; # cf CLI needs node >= 22.18
    bun.enable = true;
  };

  env.SUPABASE_PROJECT_REF = "jcxbdufwhmxyzvatphkm";
  env.SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID = "Ov23lifWwZZZ2OwcOzoz";

  scripts = {
    # secrets come from secretspec (keyring), never from files in the repo
    sb-config-push.exec = ''secretspec run -- supabase config push --remote --yes'';
    sb-db-push.exec = ''secretspec run -- bash -c 'supabase db push --remote --yes -p "$SUPABASE_DB_PASSWORD"' '';
    web-deploy.exec = ''cd "$DEVENV_ROOT/web" && bun run build && cf deploy'';
  };

  enterShell = ''
    echo "🧊 igloo devenv · supabase $(supabase --version 2>/dev/null) · cf $(cf --version 2>/dev/null) · bun $(bun --version)"
  '';
}
