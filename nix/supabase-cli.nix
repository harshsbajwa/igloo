# Pinned Supabase CLI (prebuilt release binary; nixpkgs lags upstream)
{ pkgs }:
let
  version = "3.6.0";
  src = {
    aarch64-darwin = { plat = "darwin_arm64"; hash = "sha256-QZyirEL9rD7vWjR0pMbQwXhubVM8L2BgTtaLPpud+fw="; };
    x86_64-darwin = { plat = "darwin_amd64"; hash = "sha256-p76tMsAt/KfL4p7Sg+Gz7llK5/TwN5Xeqv5u9QTI8eA="; };
    x86_64-linux = { plat = "linux_amd64"; hash = "sha256-y7pqOZYP87TKjIBSwK5B3RUNFfD6UP4dhuKeLpaJAyc="; };
    aarch64-linux = { plat = "linux_arm64"; hash = "sha256-lHQfOvpckymUEXPPj4OGGTmhC5VxIFDdUDcBGPBaVP0="; };
  }.${pkgs.stdenv.hostPlatform.system};
in
pkgs.stdenvNoCC.mkDerivation {
  pname = "supabase-cli";
  inherit version;
  src = pkgs.fetchurl {
    url = "https://github.com/supabase/cli/releases/download/v${version}/supabase_${version}_${src.plat}.tar.gz";
    inherit (src) hash;
  };
  sourceRoot = ".";
  dontBuild = true;
  installPhase = "install -Dm755 supabase $out/bin/supabase";
}
