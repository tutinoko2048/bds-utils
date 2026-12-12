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

## Features

- Check for Bedrock Dedicated Server updates
- Download and install the latest version
- Switch between different versions
- Cache management for faster downloads

## License

This project is licensed under the same license as the parent project.
