# Pinned Cloudflare `cf` CLI (npm package `cf`), runs on node 26
{ pkgs }:
pkgs.buildNpmPackage {
  pname = "cf";
  version = "1.1.0";
  src = ./.;
  npmDepsHash = "sha256-9+9+ZYechiYgAFdhe8DNp5lDvEDvvhgTQWL+D+baIxw=";
  nodejs = pkgs.nodejs_26;
  dontNpmBuild = true;
  npmFlags = [ "--ignore-scripts" ];
  installPhase = ''
    mkdir -p $out/lib $out/bin
    cp -r node_modules $out/lib/
    for b in cf cloudflare; do
      makeWrapper ${pkgs.nodejs_26}/bin/node $out/bin/$b --add-flags $out/lib/node_modules/cf/bin/cf
    done
  '';
}
