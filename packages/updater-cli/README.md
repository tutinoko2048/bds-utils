# bds-updater

Bedrock Dedicated Server updater CLI tool.

## Installation

Requires Node.js 22.12.0 or later.

```bash
npm install -g bds-updater
```

## Usage

```bash
npx bds-updater
```

or if installed globally:

```bash
bds-updater
# or the short alias
bdsup
```

### Non-interactive install

Give the version to install to skip the version selection. `--yes` (`-y`) also skips every confirmation and accepts the EULA, so it can run from scripts.

```bash
bds-updater stable --yes        # latest stable (`latest` also works)
bds-updater preview --yes       # latest preview
bds-updater 1.21.130.4 --yes    # a specific version (stable or preview)
```

If the version is already installed, nothing is done (add `--force` to reinstall). It exits with a non-zero code when the installation fails or the version does not exist.

Installing a version older than the installed one asks for confirmation, because worlds opened with a newer version may not open with an older one. With `--yes` it stops instead; add `--allow-downgrade` to install it anyway. This also applies to `stable` when a newer preview is installed.

### Keeping your own files

When switching versions, the files in the server package are overwritten, and the folders in it (such as `behavior_packs`, `resource_packs` and `definitions`) are replaced as a whole, as they hold the server's own data. Put your packs in `worlds/<world>/behavior_packs` and `worlds/<world>/resource_packs`, or in `development_behavior_packs` and `development_resource_packs`: folders that are not in the package are never touched. `allowlist.json`, `permissions.json` and `whitelist.json` are kept, and `server.properties`, `config/default/permissions.json` and `packetlimitconfig.json` are merged: your values stay, and what is new in the package is added.

To keep more files or folders, put `bds-updater.json` in the server folder and list paths relative to the server folder in `keep`. A listed folder is kept with everything in it, and a listed file is left as it is even if it would be merged otherwise. Comments are allowed.

```jsonc
{
  "keep": [
    "bedrock_server_how_to.html",
    "profanity_filter.wlist", // comments are allowed
  ],
}
```

### Endstone

If the server folder has `version.txt` or `endstone.toml`, `version.txt` is updated to the installed version in the format [Endstone](https://github.com/EndstoneMC/endstone) uses (for example `26.65` for 1.26.65.1), so that Endstone does not see a stale version.

## Features

- Check for Bedrock Dedicated Server updates
- Download and install the latest version
- Switch between different versions
- Cache management for faster downloads
- Verifies the download against the published SHA-1 and size

## License

This project is licensed under the same license as the parent project.
