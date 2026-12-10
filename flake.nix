{
  description = "builderday dev shell: pinned supabase-cli + bun/node";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachSystem [ "aarch64-darwin" "x86_64-darwin" "x86_64-linux" "aarch64-linux" ] (system:
      let
        pkgs = import nixpkgs { inherit system; };

        # Pinned Supabase CLI (prebuilt release binary; nixpkgs lags upstream)
        supabaseVersion = "3.6.0";
        supabaseSrc = {
          aarch64-darwin = { plat = "darwin_arm64"; hash = "sha256-QZyirEL9rD7vWjR0pMbQwXhubVM8L2BgTtaLPpud+fw="; };
          x86_64-darwin = { plat = "darwin_amd64"; hash = "sha256-p76tMsAt/KfL4p7Sg+Gz7llK5/TwN5Xeqv5u9QTI8eA="; };
          x86_64-linux = { plat = "linux_amd64"; hash = "sha256-y7pqOZYP87TKjIBSwK5B3RUNFfD6UP4dhuKeLpaJAyc="; };
          aarch64-linux = { plat = "linux_arm64"; hash = "sha256-lHQfOvpckymUEXPPj4OGGTmhC5VxIFDdUDcBGPBaVP0="; };
        }.${system};

        supabase-cli = pkgs.stdenvNoCC.mkDerivation {
          pname = "supabase-cli";
          version = supabaseVersion;
          src = pkgs.fetchurl {
            url = "https://github.com/supabase/cli/releases/download/v${supabaseVersion}/supabase_${supabaseVersion}_${supabaseSrc.plat}.tar.gz";
            hash = supabaseSrc.hash;
          };
          sourceRoot = ".";
          dontBuild = true;
          installPhase = ''
            install -Dm755 supabase $out/bin/supabase
          '';
        };
      in
      {
        packages.supabase-cli = supabase-cli;
        devShells.default = pkgs.mkShell {
          packages = [
            supabase-cli
            pkgs.bun
            pkgs.nodejs_22
            pkgs.pnpm
            pkgs.deno # supabase edge functions tooling
            pkgs.postgresql_17 # psql client
            pkgs.jq
          ];
          shellHook = ''
            echo "builderday shell: supabase $(supabase --version 2>/dev/null)"
          '';
        };
      });
}
