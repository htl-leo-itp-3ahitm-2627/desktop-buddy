#!/usr/bin/env bash
set -euo pipefail

workdir=$(mktemp -d)
trap 'rm -rf "$workdir"' EXIT

pnpm pack --pack-destination "$workdir"
printf '{"name":"webuntis-client-smoke","private":true,"type":"module"}\n' > "$workdir/package.json"

cd "$workdir"
pnpm add --offline ./*.tgz
node --input-type=module -e '
  import { WebUntisClient } from "webuntis-client";
  const client = new WebUntisClient({
    host: "https://htl-leonding.webuntis.com",
    school: "htl-leonding",
  });
  if (typeof client.loginWithPassword !== "function") process.exit(1);
'
test -f node_modules/webuntis-client/dist/index.d.ts
