# bds-utils

A collection of CLI tools for managing Bedrock Dedicated Server (BDS).

## 🛠️ Tools

### bds-utils

A utility management tool for Bedrock Dedicated Server.

**Features:**

- 🚀 Server Updater - Update or switch the version of Bedrock Dedicated Server ([details](#bds-updater))
- 📦 Addon Manager - Enable/disable addons for worlds
- 🌏 World Settings Editor - Edit world settings and experimental features (custom experiment keys supported)
- 📜 Script Permissions Editor - Edit allowed script modules in `config/default/permissions.json`
- 🔄 Level.dat Restorer - Restore level.dat file from level.dat_old

**Installation:**

Via npm (requires Node.js 22.12.0 or later):

```bash
npm install -g @bds-utils/cli
```

Or download the executable directly:
https://github.com/tutinoko2048/bds-utils/releases

**Usage:**

```bash
bds-utils
```

With specifying the server path:

```bash
bds-utils -c <path-to-server>
```

Each tool can also be launched directly as a subcommand:

| Command                      | Tool                      |
| ---------------------------- | ------------------------- |
| `bds-utils update`           | Server Updater            |
| `bds-utils addon`            | Addon Manager             |
| `bds-utils world-settings`   | World Settings Editor     |
| `bds-utils permissions`      | Script Permissions Editor |
| `bds-utils restore-leveldat` | Level.dat Restorer        |

Run `bds-utils --help` for all commands and options.

**Shell completion:**

Tab completion for commands and options is available for bash, zsh, fish and PowerShell.

```bash
# bash
bds-utils complete bash > ~/.local/share/bash-completion/completions/bds-utils

# zsh (the directory must be in your fpath)
bds-utils complete zsh > ~/.zsh/completions/_bds-utils

# fish
bds-utils complete fish > ~/.config/fish/completions/bds-utils.fish
```

```powershell
# PowerShell
bds-utils complete powershell >> $PROFILE
```

The generated script contains the path of the installed `bds-utils`, so generate it again if you move or reinstall it.

---

### bds-updater

A CLI tool for updating Bedrock Dedicated Server.

**Features:**

- Check for the latest BDS version
- Download and install the latest version
- Switch between versions

**Installation:**

Via npm (requires Node.js 22.12.0 or later):

```bash
npm install -g bds-updater
```

Or download the executable directly: https://github.com/tutinoko2048/bds-utils/releases/latest

Or using bun:

```bash
bunx bds-updater
```

**Usage:**

Via installed package:

```bash
bds-updater
# or the short alias
bdsup
```

The `bdsup` alias is only available when installed globally (`bunx`/`npx` need the package name `bds-updater`).

Or you can run directly with using bunx as shown above.

**Non-interactive install:**

Give the version to install to skip the version selection. `--yes` (`-y`) also skips every confirmation and accepts the EULA, so it can run from scripts.

```bash
bds-updater stable --yes        # latest stable (`latest` also works)
bds-updater preview --yes       # latest preview
bds-updater 1.21.130.4 --yes    # a specific version (stable or preview)
```

The same options work with `bds-utils update`. If the version is already installed, nothing is done (add `--force` to reinstall). It exits with a non-zero code when the installation fails or the version does not exist.

---

## 📋 License

Licensed under the MIT License.
