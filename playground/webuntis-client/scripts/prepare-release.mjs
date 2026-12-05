import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const destination = process.argv[2];
const repository = process.env.GITHUB_REPOSITORY;
if (!destination || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) {
  throw new Error(
    "Pass the staging directory and set GITHUB_REPOSITORY to owner/repository.",
  );
}

const [owner] = repository.split("/");
const {
  private: _private,
  scripts: _scripts,
  devDependencies: _devDependencies,
  ...manifest
} = JSON.parse(await readFile("package.json", "utf8"));
manifest.name = `@${owner.toLowerCase()}/webuntis-client`;
manifest.repository = {
  type: "git",
  url: `git+https://github.com/${repository}.git`,
};

await mkdir(destination);
await Promise.all([
  ...["dist", "README.md", "LICENSE", "operations.md"].map((path) =>
    cp(path, join(destination, path), { recursive: true }),
  ),
  writeFile(
    join(destination, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  ),
]);
